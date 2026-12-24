import { beforeEach, describe, expect, it, vi } from 'vitest';

import { garmentFixture } from '@/domain/testing';
import type { Furniture, Outfit, Slot } from '@/domain/types';

import { useStore } from './store';

const deleted = vi.hoisted(() => [] as string[]);

vi.mock('expo-sqlite', async () => {
  const { openTestDatabase } = await import('./testing');
  return { openDatabaseAsync: async () => openTestDatabase() };
});
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('./reminder', () => ({ keepDailyReminder: async (hour: number | null) => hour === null }));
vi.mock('./device-files', () => ({ cleanUp: () => {} }));
vi.mock('@/imaging/files', () => ({ deleteImage: (ref: string | null) => { if (ref) deleted.push(ref); } }));

const time = '2026-12-01T08:30:00.000Z';
const closet: Furniture = { id: 'f1', name: 'Armadio', room: '', image: 'closet.jpg', imageAspect: 1, widthCm: 100, heightCm: 200, createdAt: time };
const slot = (id: string): Slot => ({ id, furnitureId: 'f1', label: id, kind: 'shelf', x: 0, y: 0, w: 1, h: 0.2, capacity: 10 });
const outfit = (id: string, garmentIds: string[]): Outfit => ({ id, name: id, garmentIds, favorite: false, renderImage: `${id}.png`, createdAt: time });
const store = () => useStore.getState();
const day = '2026-12-22';

/** The state must always equal what a restart would load. */
async function expectSaved() {
  const { garments, furniture, slots, outfits, wearLog, plans, settings } = store();
  await store().load();
  // Lists may come back in another order; rows may not differ.
  const byId = (rows: { id?: string; date?: string }[]) => Object.fromEntries(rows.map((row) => [row.id ?? row.date, row]));
  for (const [before, after] of [
    [garments, store().garments], [furniture, store().furniture], [slots, store().slots], [outfits, store().outfits],
    [plans, store().plans],
  ]) expect(byId(after)).toEqual(byId(before));
  expect(store().wearLog).toEqual(wearLog);
  expect(store().settings).toEqual(settings);
}

beforeEach(async () => {
  await store().load();
  await store().replaceAll({ garments: [], furniture: [], slots: [], outfits: [], wearLog: [], plans: [] }, { reminderHour: null });
  await store().putFurniture(closet, [slot('s1'), slot('s2')]);
  await store().putGarments([
    garmentFixture('shirt', 'shirt', { image: 'shirt.png', slotId: 's1' }), garmentFixture('jeans', 'jeans', { slotId: 's2' }),
  ]);
  deleted.length = 0;
});

describe('store', () => {
  it('keeps every change when actions overlap', async () => {
    await Promise.all([
      store().assignSlots([{ garmentId: 'shirt', slotId: 's2' }]),
      store().setStatus(['shirt'], 'laundry'),
      store().putGarment(garmentFixture('coat', 'coat')),
      store().setSetting('serverUrl', 'https://a.example'),
      store().setSetting('aiConsent', true),
    ]);
    expect(store().garments.find((garment) => garment.id === 'shirt')).toMatchObject({ slotId: 's2', status: 'laundry' });
    expect(store().garments).toHaveLength(3);
    expect(store().settings).toMatchObject({ serverUrl: 'https://a.example', aiConsent: true });
    await expectSaved();
  });

  it('changes nothing after a failed write, and keeps working', async () => {
    const before = store().garments;
    await expect(store().assignSlots([{ garmentId: 'shirt', slotId: 's2' }, { garmentId: 'jeans', slotId: 'nowhere' }])).rejects.toThrow();
    expect(store().garments).toBe(before);
    await store().setStatus(['jeans'], 'lent');
    await expectSaved();
  });

  it('cleans outfits, plans, wear log and photos when a garment is deleted', async () => {
    await store().putOutfit(outfit('both', ['shirt', 'jeans']));
    await store().planDay(day, 'both');
    await store().wear(day, ['shirt', 'jeans'], 'both');
    await store().wear('2026-12-21', ['shirt'], null);
    await store().removeGarment('shirt');
    expect(store().outfits).toEqual([]);
    expect(store().plans).toEqual([]);
    expect(store().wearLog).toMatchObject([{ date: day, garmentIds: ['jeans'], outfitId: null }]);
    expect(deleted).toEqual(['shirt.png', 'both.png']);
    await expectSaved();
  });

  it('does not bring back an outfit whose garment was deleted meanwhile', async () => {
    const late = outfit('late', ['shirt', 'jeans']);
    await store().putOutfit(late);
    await store().removeGarment('shirt');
    await expect(store().putOutfit({ ...late, renderImage: 'new.png' })).rejects.toThrow();
    expect(store().outfits).toEqual([]);
  });

  it('counts the same clothes once a day', async () => {
    await Promise.all([store().wear(day, ['shirt', 'jeans'], null), store().wear(day, ['jeans', 'shirt'], null)]);
    expect(store().wearLog).toHaveLength(1);
    await store().putOutfit(outfit('both', ['shirt', 'jeans']));
    await store().wear(day, ['shirt', 'jeans'], 'both');
    expect(store().wearLog).toMatchObject([{ outfitId: 'both' }]);
    await store().wear(day, ['jeans'], null);
    await store().wear('2026-12-23', ['shirt', 'jeans'], 'both');
    expect(store().wearLog).toHaveLength(3);
    await expectSaved();
  });

  it('frees garments from deleted compartments', async () => {
    await store().putFurniture({ ...closet, name: 'Nuovo' }, [slot('s1')]);
    expect(store().garments.map((garment) => garment.slotId).sort()).toEqual([null, 's1']);
    await expectSaved();
    const edited = store().garments.find((garment) => garment.slotId === 's1')!;
    await store().removeFurniture('f1');
    await store().putGarment({ ...edited, name: 'Salvato dopo' });
    expect(store().garments.every((garment) => garment.slotId === null)).toBe(true);
    expect(deleted).toEqual(['closet.jpg']);
    await expectSaved();
  });

  it('turns the reminder off in settings when the system no longer allows it', async () => {
    await store().setSetting('reminderHour', 7);
    await store().load();
    expect(store().settings.reminderHour).toBeNull();
  });
});
