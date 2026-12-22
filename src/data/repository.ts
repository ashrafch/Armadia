import type { SQLiteDatabase } from 'expo-sqlite';

import type { Furniture, Garment, Outfit, PlanEntry, Slot, WearEntry } from '@/domain/types';

type Value = string | number | null;
type Row = Record<string, Value>;

const flag = (value: boolean) => (value ? 1 : 0);
const json = <T,>(value: Value, fallback: T): T => {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

/** Inserts or updates by primary key. Unlike REPLACE, it does not fire ON DELETE on related rows. */
async function upsert(db: SQLiteDatabase, table: string, key: string, row: Row): Promise<void> {
  const columns = Object.keys(row);
  const updates = columns.filter((column) => column !== key).map((column) => `${column} = excluded.${column}`);
  await db.runAsync(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
     ON CONFLICT(${key}) DO UPDATE SET ${updates.join(', ')}`,
    Object.values(row),
  );
}

export const saveGarment = (db: SQLiteDatabase, g: Garment) =>
  upsert(db, 'garments', 'id', {
    id: g.id, name: g.name, type: g.type, color: g.color, secondary_color: g.secondaryColor, pattern: g.pattern,
    fabric: g.fabric, brand: g.brand, size: g.size, warmth: g.warmth, formality: g.formality,
    seasons: JSON.stringify(g.seasons), waterproof: flag(g.waterproof), favorite: flag(g.favorite), status: g.status,
    price: g.price, notes: g.notes, original_image: g.originalImage, image: g.image, image_aspect: g.imageAspect,
    slot_id: g.slotId, fit: g.fit ? JSON.stringify(g.fit) : null, created_at: g.createdAt,
  });

const toGarment = (r: Row): Garment => ({
  id: r.id as string, name: r.name as string, type: r.type as Garment['type'], color: r.color as string,
  secondaryColor: r.secondary_color as string | null, pattern: r.pattern as Garment['pattern'],
  fabric: r.fabric as string, brand: r.brand as string, size: r.size as string, warmth: r.warmth as number,
  formality: r.formality as number, seasons: json(r.seasons, []), waterproof: r.waterproof === 1,
  favorite: r.favorite === 1, status: r.status as Garment['status'], price: r.price as number | null,
  notes: r.notes as string, originalImage: r.original_image as string | null, image: r.image as string | null,
  imageAspect: r.image_aspect as number, slotId: r.slot_id as string | null, fit: json(r.fit, null),
  createdAt: r.created_at as string,
});

export const saveFurniture = (db: SQLiteDatabase, f: Furniture) =>
  upsert(db, 'furniture', 'id', {
    id: f.id, name: f.name, room: f.room, image: f.image, image_aspect: f.imageAspect, width_cm: f.widthCm,
    height_cm: f.heightCm, created_at: f.createdAt,
  });

const toFurniture = (r: Row): Furniture => ({
  id: r.id as string, name: r.name as string, room: r.room as string, image: r.image as string | null,
  imageAspect: r.image_aspect as number, widthCm: r.width_cm as number, heightCm: r.height_cm as number,
  createdAt: r.created_at as string,
});

export const saveSlot = (db: SQLiteDatabase, s: Slot) =>
  upsert(db, 'slots', 'id', {
    id: s.id, furniture_id: s.furnitureId, label: s.label, kind: s.kind, x: s.x, y: s.y, w: s.w, h: s.h,
    capacity: s.capacity,
  });

const toSlot = (r: Row): Slot => ({
  id: r.id as string, furnitureId: r.furniture_id as string, label: r.label as string, kind: r.kind as Slot['kind'],
  x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number, capacity: r.capacity as number,
});

export const saveOutfit = (db: SQLiteDatabase, o: Outfit) =>
  upsert(db, 'outfits', 'id', {
    id: o.id, name: o.name, garment_ids: JSON.stringify(o.garmentIds), favorite: flag(o.favorite),
    render_image: o.renderImage, created_at: o.createdAt,
  });

const toOutfit = (r: Row): Outfit => ({
  id: r.id as string, name: r.name as string, garmentIds: json(r.garment_ids, []), favorite: r.favorite === 1,
  renderImage: r.render_image as string | null, createdAt: r.created_at as string,
});

export const saveWear = (db: SQLiteDatabase, w: WearEntry) =>
  upsert(db, 'wear_log', 'id', {
    id: w.id, date: w.date, garment_ids: JSON.stringify(w.garmentIds), outfit_id: w.outfitId,
  });

const toWear = (r: Row): WearEntry => ({
  id: r.id as string, date: r.date as string, garmentIds: json(r.garment_ids, []), outfitId: r.outfit_id as string | null,
});

export const savePlan = (db: SQLiteDatabase, p: PlanEntry) =>
  upsert(db, 'plans', 'date', { date: p.date, outfit_id: p.outfitId });

export const saveSetting = (db: SQLiteDatabase, key: string, value: unknown) =>
  upsert(db, 'settings', 'key', { key, value: JSON.stringify(value) });

export async function readSetting(db: SQLiteDatabase, key: string): Promise<unknown> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return json<unknown>(row?.value ?? null, null);
}

export async function loadAll(db: SQLiteDatabase) {
  const all = <T,>(sql: string, map: (row: Row) => T) => db.getAllAsync<Row>(sql).then((rows) => rows.map(map));
  const settings = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  return {
    garments: await all('SELECT * FROM garments ORDER BY created_at DESC', toGarment),
    furniture: await all('SELECT * FROM furniture ORDER BY created_at', toFurniture),
    slots: await all('SELECT * FROM slots ORDER BY y, x', toSlot),
    outfits: await all('SELECT * FROM outfits ORDER BY created_at DESC', toOutfit),
    wearLog: await all('SELECT * FROM wear_log ORDER BY date DESC, rowid DESC', toWear),
    plans: await all('SELECT * FROM plans ORDER BY date', (r): PlanEntry => ({
      date: r.date as string, outfitId: r.outfit_id as string,
    })),
    settings: Object.fromEntries(settings.map((row) => [row.key, json<unknown>(row.value, null)])),
  };
}

export type WardrobeData = Omit<Awaited<ReturnType<typeof loadAll>>, 'settings'>;

/** Swaps the whole wardrobe. Settings that are not given stay as they are. */
export async function replaceAll(db: SQLiteDatabase, data: WardrobeData, settings: Record<string, unknown>): Promise<void> {
  await db.execAsync(`
    DELETE FROM plans; DELETE FROM wear_log; DELETE FROM outfits; DELETE FROM garments; DELETE FROM slots; DELETE FROM furniture;
  `);
  for (const item of data.furniture) await saveFurniture(db, item);
  for (const slot of data.slots) await saveSlot(db, slot);
  for (const garment of data.garments) await saveGarment(db, garment);
  for (const outfit of data.outfits) await saveOutfit(db, outfit);
  // Oldest first: the insertion order tells apart two entries of the same day.
  for (const entry of [...data.wearLog].reverse()) await saveWear(db, entry);
  for (const plan of data.plans) await savePlan(db, plan);
  for (const [key, value] of Object.entries(settings)) await saveSetting(db, key, value);
}
