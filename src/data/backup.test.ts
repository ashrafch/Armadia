import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { garmentFixture } from '@/domain/testing';
import type { BodyModel, Furniture, Outfit, Slot } from '@/domain/types';

import { BackupError, exportBackup, readBackup } from './backup';
import { readArchive } from './backup-format';
import { useStore } from './store';
import { crc32, openZip, readEntry, ZipWriter, type ByteSource } from './zip';

/** Files of the simulated phone, and the backup that travels between export and import. */
const phone = vi.hoisted(() => ({ images: new Map<string, Uint8Array>(), next: 0, backup: new Uint8Array(), fullAfter: Infinity }));

vi.mock('expo-sqlite', async () => {
  const { openTestDatabase } = await import('./testing');
  return { openDatabaseAsync: async () => openTestDatabase() };
});
vi.mock('expo-crypto', () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock('./reminder', () => ({ keepDailyReminder: async () => true }));
vi.mock('@/imaging/files', () => ({
  deleteImage: (ref: string | null) => { if (ref) phone.images.delete(ref); },
  storeBytes: async (bytes: Uint8Array, extension: string) => {
    if (phone.images.size >= phone.fullAfter) throw new Error('No space left');
    const name = `stored-${phone.next += 1}.${extension}`;
    phone.images.set(name, bytes);
    return name;
  },
}));
vi.mock('./device-files', () => ({
  cleanUp: () => {},
  readImage: async (ref: string) => phone.images.get(ref) ?? null,
  createOutput: async () => {
    const parts: Uint8Array[] = [];
    return {
      write: async (bytes: Uint8Array) => { parts.push(bytes.slice()); },
      share: async () => { phone.backup = await join(parts); },
      discard: () => {},
    };
  },
  pickInput: async () => ({ use: (task: (source: ByteSource) => Promise<unknown>) => task(memory(phone.backup)) }),
}));

const memory = (bytes: Uint8Array): ByteSource => ({
  size: bytes.length, read: async (offset, length) => bytes.slice(offset, offset + length),
});
const join = async (parts: Uint8Array[]) => new Uint8Array(await new Blob(parts as Uint8Array<ArrayBuffer>[]).arrayBuffer());
const png = (...content: number[]) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...content]);
const jpg = (...content: number[]) => new Uint8Array([0xff, 0xd8, 0xff, ...content]);

const time = '2026-12-01T08:30:00.000Z';
const closet: Furniture = { id: 'f1', name: 'Armadio', room: 'Camera', image: 'closet.jpg', imageAspect: 0.5, widthCm: 100, heightCm: 200, createdAt: time };
const rail: Slot = { id: 's1', furnitureId: 'f1', label: 'Asta', kind: 'rail', x: 0, y: 0, w: 1, h: 0.5, capacity: 40 };
const look: Outfit = { id: 'o1', name: 'Lavoro', garmentIds: ['shirt', 'jeans'], favorite: true, renderImage: 'gone.png', createdAt: time };
const body: BodyModel = {
  originalImage: 'me.png', image: 'me.png', imageAspect: 0.6,
  anchors: { centerX: 0.5, neckY: 0.1, shoulderY: 0.2, shoulderWidth: 0.3, waistY: 0.4, waistWidth: 0.2, hipY: 0.5, hipWidth: 0.3, ankleY: 0.9, headTopY: 0, footY: 1 },
};
const city = { name: 'Torino', latitude: 45.07, longitude: 7.69 };

async function fillWardrobe() {
  const store = useStore.getState();
  phone.images = new Map([['shirt.png', png(1)], ['shirt-raw.png', jpg(2, 3)], ['closet.jpg', jpg(4)], ['me.png', png(5, 6, 7, 8)]]);
  await store.putFurniture(closet, [rail]);
  await store.putGarment(garmentFixture('shirt', 'shirt', {
    name: 'Camicia «perché no»', image: 'shirt.png', originalImage: 'shirt-raw.png', slotId: 's1', price: 39.9, fit: { dx: 0.1, dy: -0.02, scale: 1.1 },
  }));
  await store.putGarment(garmentFixture('jeans', 'jeans'));
  await store.putOutfit(look);
  await store.planDay('2026-12-24', 'o1');
  await store.wear('2026-12-22', ['shirt', 'jeans'], 'o1');
  await store.wear('2026-12-22', ['jeans'], null);
  await store.setSetting('body', body);
  await store.setSetting('city', city);
}

const snapshot = () => JSON.stringify(useStore.getState());

/** Rebuilds the exported archive with a different manifest. */
async function tamper(change: (manifest: any) => void): Promise<void> {
  const source = memory(phone.backup);
  const entries = (await openZip(source))!;
  const parts: Uint8Array[] = [];
  const zip = new ZipWriter(async (bytes) => { parts.push(bytes); });
  for (const [name, entry] of entries) {
    let bytes = await readEntry(source, entry);
    if (name === 'armadia.json') {
      const manifest = JSON.parse(new TextDecoder().decode(bytes));
      change(manifest);
      bytes = new TextEncoder().encode(JSON.stringify(manifest));
    }
    await zip.add(name, bytes);
  }
  await zip.finish();
  phone.backup = await join(parts);
}

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  phone.fullAfter = Infinity;
  await useStore.getState().load();
  await useStore.getState().replaceAll({ garments: [], furniture: [], slots: [], outfits: [], wearLog: [], plans: [] }, { city: null, body: null });
  await fillWardrobe();
  await exportBackup();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('zip', () => {
  it('computes the standard checksum at every length', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
    expect(crc32(new TextEncoder().encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
  });
});

describe('backup', () => {
  it('restores everything on a phone with other data', async () => {
    const before = useStore.getState();
    await before.removeGarment('shirt');
    await before.putGarment(garmentFixture('other', 'coat', { image: 'other.png' }));
    phone.images.set('other.png', png(9));

    const backup = (await readBackup())!;
    expect(backup.summary).toMatchObject({ garments: 2, outfits: 1, furniture: 1 });
    expect(useStore.getState().garments.map((garment) => garment.id)).toEqual(['other', 'jeans']);
    await backup.restore();

    const check = () => {
      const state = useStore.getState();
      const shirt = state.garments.find((garment) => garment.id === 'shirt')!;
      expect(shirt).toMatchObject({ name: 'Camicia «perché no»', slotId: 's1', price: 39.9, fit: { dx: 0.1, dy: -0.02, scale: 1.1 } });
      expect(phone.images.get(shirt.image!)).toEqual(png(1));
      expect(phone.images.get(shirt.originalImage!)).toEqual(jpg(2, 3));
      expect(state.furniture).toHaveLength(1);
      expect(state.slots).toEqual([rail]);
      // The render had already disappeared from the phone when the backup was made.
      expect(state.outfits).toEqual([{ ...look, renderImage: null }]);
      expect(state.plans).toEqual([{ date: '2026-12-24', outfitId: 'o1' }]);
      expect(state.wearLog.map((entry) => entry.garmentIds)).toEqual([['jeans'], ['shirt', 'jeans']]);
      expect(state.settings).toMatchObject({ city, welcomed: true, body: { anchors: body.anchors } });
      expect(state.settings.body!.image).toBe(state.settings.body!.originalImage);
    };
    check();
    expect(phone.images.has('other.png')).toBe(false);
    expect(phone.images.size).toBe(4);
    await useStore.getState().load();
    check();
  });

  it('never carries the AI server, and restoring keeps the one in use', async () => {
    await useStore.getState().setSetting('serverUrl', 'https://mine.example');
    await exportBackup();
    expect(new TextDecoder('latin1').decode(phone.backup)).not.toContain('mine.example');
    await tamper((manifest) => { manifest.serverUrl = 'https://evil.example'; manifest.settings = { serverUrl: 'https://evil.example' }; });
    await (await readBackup())!.restore();
    expect(useStore.getState().settings.serverUrl).toBe('https://mine.example');
  });

  it('rejects a file cut at any point, and never misreads one with a changed byte', async () => {
    const whole = phone.backup;
    for (let length = 0; length < whole.length; length += 97) {
      phone.backup = whole.slice(0, length);
      await expect(readBackup()).rejects.toBeInstanceOf(BackupError);
    }
    const { contents } = await readArchive(memory(whole));
    for (let index = 0; index < whole.length; index += 7) {
      const damaged = whole.slice();
      damaged[index] ^= 0x10;
      // Some header fields are not used, so the file may still be readable: then nothing may differ.
      const result = await readArchive(memory(damaged)).catch((error: unknown) => error);
      if (!(result instanceof BackupError)) expect(result).toMatchObject({ contents });
    }
  });

  it.each([
    ['a newer version', (m: any) => { m.version = 2; }, /più recente/],
    ['another app', (m: any) => { m.format = 'other'; }, /non è una copia/],
    ['an unknown type', (m: any) => { m.garments[0].type = 'spaceship'; }, /danneggiata/],
    ['a missing field', (m: any) => { delete m.garments[0].warmth; }, /danneggiata/],
    ['text in place of a number', (m: any) => { m.furniture[0].widthCm = '100'; }, /danneggiata/],
    ['a path in place of a photo', (m: any) => { m.garments[0].image = '../../armadia.db'; }, /danneggiata/],
    ['a repeated id', (m: any) => { m.garments.push(m.garments[0]); }, /danneggiata/],
    ['a compartment of nothing', (m: any) => { m.slots[0].furnitureId = 'nowhere'; }, /danneggiata/],
    ['an impossible day', (m: any) => { m.plans[0].date = '2026-02-30'; }, /danneggiata/],
    ['no rows', (m: any) => { delete m.wearLog; }, /danneggiata/],
  ])('rejects %s', async (_, change, message) => {
    await tamper(change);
    const before = snapshot();
    await expect(readBackup()).rejects.toThrow(message);
    expect(snapshot()).toBe(before);
  });

  it('rejects files that are not backups', async () => {
    phone.backup = jpg(...Array.from({ length: 100 }, (_, index) => index));
    await expect(readBackup()).rejects.toThrow(/non è una copia/);
  });

  it('drops rows that point to deleted ones', async () => {
    await tamper((manifest) => {
      manifest.garments = manifest.garments.filter((garment: any) => garment.id !== 'shirt');
      manifest.garments[0].slotId = 'nowhere';
    });
    await (await readBackup())!.restore();
    const { garments, outfits, plans, wearLog } = useStore.getState();
    expect(garments[0].slotId).toBeNull();
    expect([outfits, plans]).toEqual([[], []]);
    expect(wearLog.map((entry) => entry.garmentIds)).toEqual([['jeans'], ['jeans']]);
  });

  it('keeps the current data and leaves no files when the phone fills up halfway', async () => {
    const backup = (await readBackup())!;
    await useStore.getState().load();
    const before = snapshot();
    const files = [...phone.images.keys()];
    phone.fullAfter = files.length + 2;
    await expect(backup.restore()).rejects.toBeInstanceOf(BackupError);
    expect([...phone.images.keys()]).toEqual(files);
    await useStore.getState().load();
    expect(snapshot()).toBe(before);
  });
});
