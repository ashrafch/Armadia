import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';

import type { BodyModel, Furniture, Garment, GarmentStatus, Outfit, PlanEntry, Slot, WearEntry } from '@/domain/types';
import { deleteImage } from '@/imaging/files';

import { database, write } from './database';
import * as repo from './repository';

export interface City {
  name: string;
  latitude: number;
  longitude: number;
}

export interface Settings {
  welcomed: boolean;
  city: City | null;
  body: BodyModel | null;
  /** Address of the Armadia AI server; empty when the user works on-device only. */
  serverUrl: string;
  /** The user confirmed being an adult and agreed to send photos to the AI server. */
  aiConsent: boolean;
  /** Hour of the daily outfit reminder, or null when it is off. */
  reminderHour: number | null;
}

const DEFAULT_SETTINGS: Settings = {
  welcomed: false, city: null, body: null, serverUrl: '', aiConsent: false, reminderHour: null,
};

interface State {
  status: 'loading' | 'ready' | 'failed';
  garments: Garment[];
  furniture: Furniture[];
  slots: Slot[];
  outfits: Outfit[];
  wearLog: WearEntry[];
  plans: PlanEntry[];
  settings: Settings;

  load: () => Promise<void>;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<void>;
  putGarment: (garment: Garment) => Promise<void>;
  putGarments: (garments: Garment[]) => Promise<void>;
  setStatus: (ids: string[], status: GarmentStatus) => Promise<void>;
  removeGarment: (id: string) => Promise<void>;
  putFurniture: (furniture: Furniture, slots: Slot[]) => Promise<void>;
  removeFurniture: (id: string) => Promise<void>;
  assignSlots: (assignments: { garmentId: string; slotId: string | null }[]) => Promise<void>;
  putOutfit: (outfit: Outfit) => Promise<void>;
  removeOutfit: (id: string) => Promise<void>;
  planDay: (date: string, outfitId: string | null) => Promise<void>;
  wear: (date: string, garmentIds: string[], outfitId: string | null) => Promise<void>;
  undoWear: (id: string) => Promise<void>;
}

export const newId = (): string => randomUUID();

const replace = <T extends { id: string }>(items: T[], item: T): T[] =>
  items.some((other) => other.id === item.id)
    ? items.map((other) => (other.id === item.id ? item : other))
    : [item, ...items];

/**
 * The whole wardrobe lives in memory: even large ones are a few hundred rows.
 * Every action writes to SQLite first, so the state never shows unsaved data.
 */
export const useStore = create<State>((set, get) => ({
  status: 'loading',
  garments: [],
  furniture: [],
  slots: [],
  outfits: [],
  wearLog: [],
  plans: [],
  settings: DEFAULT_SETTINGS,

  load: async () => {
    set({ status: 'loading' });
    try {
      const { settings, ...data } = await repo.loadAll(await database());
      set({ ...data, settings: { ...DEFAULT_SETTINGS, ...settings }, status: 'ready' });
    } catch (error) {
      console.error('Database failed to open', error);
      set({ status: 'failed' });
    }
  },

  setSetting: async (key, value) => {
    await write((db) => repo.saveSetting(db, key, value));
    set({ settings: { ...get().settings, [key]: value } });
  },

  putGarment: async (garment) => {
    await write((db) => repo.saveGarment(db, garment));
    set({ garments: replace(get().garments, garment) });
  },

  putGarments: async (garments) => {
    await write(async (db) => {
      for (const garment of garments) await repo.saveGarment(db, garment);
    });
    set({ garments: garments.reduce(replace, get().garments) });
  },

  setStatus: async (ids, status) => {
    const changed = get().garments.filter((garment) => ids.includes(garment.id));
    await get().putGarments(changed.map((garment) => ({ ...garment, status })));
  },

  removeGarment: async (id) => {
    const garment = get().garments.find((item) => item.id === id);
    if (!garment) return;
    // An outfit that loses a garment is no longer the outfit the user saved.
    const broken = get().outfits.filter((outfit) => outfit.garmentIds.includes(id));
    await write(async (db) => {
      await db.runAsync('DELETE FROM garments WHERE id = ?', id);
      for (const outfit of broken) await db.runAsync('DELETE FROM outfits WHERE id = ?', outfit.id);
    });
    const gone = new Set(broken.map((outfit) => outfit.id));
    set({
      garments: get().garments.filter((item) => item.id !== id),
      outfits: get().outfits.filter((outfit) => !gone.has(outfit.id)),
      plans: get().plans.filter((plan) => !gone.has(plan.outfitId)),
    });
    [garment.image, garment.originalImage, ...broken.map((outfit) => outfit.renderImage)].forEach(deleteImage);
  },

  putFurniture: async (furniture, slots) => {
    const kept = new Set(slots.map((slot) => slot.id));
    const removed = get().slots.filter((slot) => slot.furnitureId === furniture.id && !kept.has(slot.id));
    await write(async (db) => {
      await repo.saveFurniture(db, furniture);
      for (const slot of removed) await db.runAsync('DELETE FROM slots WHERE id = ?', slot.id);
      for (const slot of slots) await repo.saveSlot(db, slot);
    });
    const removedIds = new Set(removed.map((slot) => slot.id));
    const exists = get().furniture.some((item) => item.id === furniture.id);
    set({
      furniture: exists ? replace(get().furniture, furniture) : [...get().furniture, furniture],
      slots: [...get().slots.filter((slot) => slot.furnitureId !== furniture.id), ...slots],
      garments: get().garments.map((garment) =>
        garment.slotId && removedIds.has(garment.slotId) ? { ...garment, slotId: null } : garment),
    });
  },

  removeFurniture: async (id) => {
    await write((db) => db.runAsync('DELETE FROM furniture WHERE id = ?', id));
    const removed = new Set(get().slots.filter((slot) => slot.furnitureId === id).map((slot) => slot.id));
    deleteImage(get().furniture.find((item) => item.id === id)?.image ?? null);
    set({
      furniture: get().furniture.filter((item) => item.id !== id),
      slots: get().slots.filter((slot) => slot.furnitureId !== id),
      garments: get().garments.map((garment) =>
        garment.slotId && removed.has(garment.slotId) ? { ...garment, slotId: null } : garment),
    });
  },

  assignSlots: async (assignments) => {
    await write(async (db) => {
      for (const { garmentId, slotId } of assignments) {
        await db.runAsync('UPDATE garments SET slot_id = ? WHERE id = ?', slotId, garmentId);
      }
    });
    const next = new Map(assignments.map((item) => [item.garmentId, item.slotId]));
    set({
      garments: get().garments.map((garment) =>
        next.has(garment.id) ? { ...garment, slotId: next.get(garment.id) ?? null } : garment),
    });
  },

  putOutfit: async (outfit) => {
    await write((db) => repo.saveOutfit(db, outfit));
    set({ outfits: replace(get().outfits, outfit) });
  },

  removeOutfit: async (id) => {
    await write((db) => db.runAsync('DELETE FROM outfits WHERE id = ?', id));
    deleteImage(get().outfits.find((outfit) => outfit.id === id)?.renderImage ?? null);
    set({
      outfits: get().outfits.filter((outfit) => outfit.id !== id),
      plans: get().plans.filter((plan) => plan.outfitId !== id),
    });
  },

  planDay: async (date, outfitId) => {
    await write((db) => (outfitId
      ? repo.savePlan(db, { date, outfitId })
      : db.runAsync('DELETE FROM plans WHERE date = ?', date)));
    const others = get().plans.filter((plan) => plan.date !== date);
    set({ plans: outfitId ? [...others, { date, outfitId }] : others });
  },

  wear: async (date, garmentIds, outfitId) => {
    const entry: WearEntry = { id: newId(), date, garmentIds, outfitId };
    await write((db) => repo.saveWear(db, entry));
    set({ wearLog: [entry, ...get().wearLog] });
  },

  undoWear: async (id) => {
    await write((db) => db.runAsync('DELETE FROM wear_log WHERE id = ?', id));
    set({ wearLog: get().wearLog.filter((entry) => entry.id !== id) });
  },
}));
