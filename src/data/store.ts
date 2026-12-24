import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';

import type { BodyModel, Furniture, Garment, GarmentStatus, Outfit, PlanEntry, Slot, WearEntry } from '@/domain/types';
import { deleteImage } from '@/imaging/files';

import { inOrder, write } from './database';
import { cleanUp } from './device-files';
import { keepDailyReminder } from './reminder';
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
  /** Swaps the whole wardrobe for a restored one. Its photos must already be in storage. */
  replaceAll: (data: repo.WardrobeData, settings: Partial<Settings>) => Promise<void>;
}

export const newId = (): string => randomUUID();

const replace = <T extends { id: string }>(items: T[], item: T): T[] =>
  items.some((other) => other.id === item.id)
    ? items.map((other) => (other.id === item.id ? item : other))
    : [item, ...items];

const without = <T extends { id: string }>(items: T[], ids: Set<string>): T[] => items.filter((item) => !ids.has(item.id));

/** Garments keep existing when their compartment goes away. */
const evict = (garments: Garment[], slotIds: Set<string>): Garment[] =>
  garments.map((garment) => (garment.slotId && slotIds.has(garment.slotId) ? { ...garment, slotId: null } : garment));

type Images = Pick<State, 'garments' | 'furniture' | 'outfits' | 'settings'>;

const imagesOf = ({ garments, furniture, outfits, settings }: Images): (string | null)[] => [
  ...garments.flatMap((garment) => [garment.image, garment.originalImage]),
  ...furniture.map((item) => item.image),
  ...outfits.map((outfit) => outfit.renderImage),
  settings.body?.image ?? null, settings.body?.originalImage ?? null,
];

/** Unused photos are only removed at the first load: later a screen may hold one that is not saved yet. */
let cleaned = false;

/** Same garments, in any order. */
const sameGarments = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * The whole wardrobe lives in memory: even large ones are a few hundred rows.
 * Every action goes through `change`: it waits its turn, reads the state left by the previous one,
 * writes to SQLite and only then updates the state. A failed write changes nothing and rejects.
 */
export const useStore = create<State>((set, get) => {
  const change = async (task: (db: SQLiteDatabase, state: State) => Promise<Partial<State>>): Promise<void> => {
    await write((db) => task(db, get()), (next) => set(next));
  };

  return {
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
        await inOrder(async (db) => {
          const { settings: stored, ...data } = await repo.loadAll(db);
          const known = Object.entries(stored).filter(([key]) => key in DEFAULT_SETTINGS);
          const settings: Settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(known) };
          if (!cleaned) cleanUp(new Set(imagesOf({ ...data, settings }).filter((ref) => ref !== null)));
          cleaned = true;
          set({ ...data, settings, status: 'ready' });
        });
      } catch (error) {
        console.error('Database failed to open', error);
        set({ status: 'failed' });
        return;
      }
      try {
        if (!(await keepDailyReminder(get().settings.reminderHour))) await get().setSetting('reminderHour', null);
      } catch (error) {
        console.warn('Reminder not checked', error);
      }
    },

    setSetting: (key, value) => change(async (db, { settings }) => {
      await repo.saveSetting(db, key, value);
      return { settings: { ...settings, [key]: value } };
    }),

    putGarment: (garment) => get().putGarments([garment]),

    putGarments: (garments) => change(async (db, state) => {
      const places = new Set(state.slots.map((slot) => slot.id));
      // The compartment may have been deleted while the garment was being edited.
      const rows = garments.map((garment) =>
        (garment.slotId && !places.has(garment.slotId) ? { ...garment, slotId: null } : garment));
      for (const row of rows) await repo.saveGarment(db, row);
      return { garments: rows.reduce(replace, state.garments) };
    }),

    setStatus: (ids, status) => change(async (db, { garments }) => {
      for (const id of ids) await db.runAsync('UPDATE garments SET status = ? WHERE id = ?', status, id);
      return { garments: garments.map((garment) => (ids.includes(garment.id) ? { ...garment, status } : garment)) };
    }),

    removeGarment: async (id) => {
      const unused: (string | null)[] = [];
      await change(async (db, state) => {
        // An outfit that loses a garment is no longer the outfit the user saved.
        const broken = state.outfits.filter((outfit) => outfit.garmentIds.includes(id));
        const gone = new Set(broken.map((outfit) => outfit.id));
        await db.runAsync('DELETE FROM garments WHERE id = ?', id);
        for (const outfit of broken) await db.runAsync('DELETE FROM outfits WHERE id = ?', outfit.id);

        const wearLog: WearEntry[] = [];
        for (const entry of state.wearLog) {
          if (!entry.garmentIds.includes(id)) {
            wearLog.push(entry);
            continue;
          }
          const garmentIds = entry.garmentIds.filter((item) => item !== id);
          const next = { ...entry, garmentIds, outfitId: entry.outfitId && gone.has(entry.outfitId) ? null : entry.outfitId };
          if (garmentIds.length === 0) {
            await db.runAsync('DELETE FROM wear_log WHERE id = ?', entry.id);
          } else {
            await repo.saveWear(db, next);
            wearLog.push(next);
          }
        }

        for (const garment of state.garments) if (garment.id === id) unused.push(garment.image, garment.originalImage);
        unused.push(...broken.map((outfit) => outfit.renderImage));
        return {
          garments: without(state.garments, new Set([id])), outfits: without(state.outfits, gone), wearLog,
          plans: state.plans.filter((plan) => !gone.has(plan.outfitId)),
        };
      });
      unused.forEach(deleteImage);
    },

    putFurniture: (furniture, slots) => change(async (db, state) => {
      const kept = new Set(slots.map((slot) => slot.id));
      const removed = new Set(state.slots
        .filter((slot) => slot.furnitureId === furniture.id && !kept.has(slot.id)).map((slot) => slot.id));
      await repo.saveFurniture(db, furniture);
      for (const id of removed) await db.runAsync('DELETE FROM slots WHERE id = ?', id);
      for (const slot of slots) await repo.saveSlot(db, slot);
      const exists = state.furniture.some((item) => item.id === furniture.id);
      return {
        furniture: exists ? replace(state.furniture, furniture) : [...state.furniture, furniture],
        slots: [...state.slots.filter((slot) => slot.furnitureId !== furniture.id), ...slots],
        garments: evict(state.garments, removed),
      };
    }),

    removeFurniture: async (id) => {
      let image: string | null = null;
      await change(async (db, state) => {
        await db.runAsync('DELETE FROM furniture WHERE id = ?', id);
        image = state.furniture.find((item) => item.id === id)?.image ?? null;
        const removed = new Set(state.slots.filter((slot) => slot.furnitureId === id).map((slot) => slot.id));
        return {
          furniture: without(state.furniture, new Set([id])), slots: without(state.slots, removed),
          garments: evict(state.garments, removed),
        };
      });
      deleteImage(image);
    },

    assignSlots: (assignments) => change(async (db, { garments }) => {
      for (const { garmentId, slotId } of assignments) {
        await db.runAsync('UPDATE garments SET slot_id = ? WHERE id = ?', slotId, garmentId);
      }
      const next = new Map(assignments.map((item) => [item.garmentId, item.slotId]));
      return {
        garments: garments.map((garment) =>
          (next.has(garment.id) ? { ...garment, slotId: next.get(garment.id) ?? null } : garment)),
      };
    }),

    putOutfit: (outfit) => change(async (db, { outfits, garments }) => {
      // A slow save, such as a realistic render, must not bring back an outfit that lost its garments.
      const owned = new Set(garments.map((garment) => garment.id));
      if (!outfit.garmentIds.every((id) => owned.has(id))) throw new Error('The outfit has a garment that no longer exists');
      await repo.saveOutfit(db, outfit);
      return { outfits: replace(outfits, outfit) };
    }),

    removeOutfit: async (id) => {
      let image: string | null = null;
      await change(async (db, state) => {
        await db.runAsync('DELETE FROM outfits WHERE id = ?', id);
        image = state.outfits.find((outfit) => outfit.id === id)?.renderImage ?? null;
        return {
          outfits: without(state.outfits, new Set([id])), plans: state.plans.filter((plan) => plan.outfitId !== id),
        };
      });
      deleteImage(image);
    },

    planDay: (date, outfitId) => change(async (db, { plans }) => {
      if (outfitId) await repo.savePlan(db, { date, outfitId });
      else await db.runAsync('DELETE FROM plans WHERE date = ?', date);
      const others = plans.filter((plan) => plan.date !== date);
      return { plans: outfitId ? [...others, { date, outfitId }] : others };
    }),

    wear: (date, garmentIds, outfitId) => change(async (db, { wearLog }) => {
      // The same clothes count once a day, however many times and from whichever screen they are confirmed.
      const same = wearLog.find((entry) => entry.date === date && sameGarments(entry.garmentIds, garmentIds));
      if (garmentIds.length === 0 || (same && (same.outfitId || !outfitId))) return {};
      const entry: WearEntry = { id: same?.id ?? newId(), date, garmentIds, outfitId };
      await repo.saveWear(db, entry);
      return { wearLog: replace(wearLog, entry) };
    }),

    undoWear: (id) => change(async (db, { wearLog }) => {
      await db.runAsync('DELETE FROM wear_log WHERE id = ?', id);
      return { wearLog: without(wearLog, new Set([id])) };
    }),

    replaceAll: async (data, changed) => {
      let unused: (string | null)[] = [];
      await change(async (db, state) => {
        await repo.replaceAll(db, data, changed);
        const next = { ...data, settings: { ...state.settings, ...changed } };
        const used = new Set(imagesOf(next));
        unused = imagesOf(state).filter((ref) => !used.has(ref));
        return next;
      });
      unused.forEach(deleteImage);
    },
  };
});
