import { fromDay, toDay } from '@/domain/dates';
import {
  GARMENT_STATUSES, GARMENT_TYPES, PATTERNS, SEASONS, SLOT_KINDS, type BodyAnchors, type BodyModel, type Furniture,
  type Garment, type Outfit, type PlanEntry, type Slot, type WearEntry,
} from '@/domain/types';

import type { WardrobeData } from './repository';
import type { City } from './store';
import { openZip, readEntry, ZipWriter, type ByteSource, type ZipEntry } from './zip';

export interface BackupSummary { garments: number; outfits: number; furniture: number; createdAt: string }

/** `message` is ready to be shown to the user. */
export class BackupError extends Error {}

/** What a backup carries. The AI server, its code and the reminder belong to one phone and stay out. */
export interface BackupContents extends WardrobeData {
  city: City | null;
  body: BodyModel | null;
}

export interface Backup {
  summary: BackupSummary;
  /** Image fields hold names of `images`, never paths. */
  contents: BackupContents;
  images: Map<string, ZipEntry>;
}

const FORMAT = 'armadia-backup';
/** Raise it when an older app could no longer read the file. */
const VERSION = 1;
const MANIFEST = 'armadia.json';

const FOREIGN = 'Questo file non è una copia di Armadia. Scegli il file .zip che hai creato dall’app.';
const DAMAGED = 'Questa copia è incompleta o danneggiata. Prova con un altro file.';
const NEWER = 'Questa copia viene da una versione più recente di Armadia. Aggiorna l’app e riprova.';

/** The type comes from the content, because names and extensions prove nothing. */
export function imageType(bytes: Uint8Array): 'png' | 'jpg' | null {
  const starts = (signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'png';
  return starts([0xff, 0xd8, 0xff]) ? 'jpg' : null;
}

/** Replaces every image reference, one at a time and each only once. `null` drops the image. */
export async function mapImages(
  contents: BackupContents, change: (ref: string) => Promise<string | null>,
): Promise<BackupContents> {
  const done = new Map<string, string | null>();
  const map = async (ref: string | null): Promise<string | null> => {
    if (ref === null) return null;
    if (!done.has(ref)) done.set(ref, await change(ref));
    return done.get(ref) ?? null;
  };
  const result: BackupContents = { ...contents, garments: [], furniture: [], outfits: [], body: null };
  for (const garment of contents.garments) {
    result.garments.push({ ...garment, image: await map(garment.image), originalImage: await map(garment.originalImage) });
  }
  for (const item of contents.furniture) result.furniture.push({ ...item, image: await map(item.image) });
  for (const outfit of contents.outfits) result.outfits.push({ ...outfit, renderImage: await map(outfit.renderImage) });
  const image = await map(contents.body?.image ?? null);
  if (contents.body && image) {
    result.body = { ...contents.body, image, originalImage: (await map(contents.body.originalImage)) ?? image };
  }
  return result;
}

const summarize = (contents: BackupContents, createdAt: string): BackupSummary => ({
  garments: contents.garments.length, outfits: contents.outfits.length, furniture: contents.furniture.length, createdAt,
});

/** Writes the whole archive. `readImage` returns null for a photo that is no longer on the phone. */
export async function writeBackup(
  output: (bytes: Uint8Array) => Promise<void>, contents: BackupContents, createdAt: string,
  readImage: (ref: string) => Promise<Uint8Array | null>,
): Promise<BackupSummary> {
  const zip = new ZipWriter(output);
  const names = new Set<string>();
  const packed = await mapImages(contents, async (ref) => {
    const bytes = await readImage(ref);
    const type = bytes && imageType(bytes);
    if (!type) {
      console.warn('Image missing from the backup');
      return null;
    }
    const name = `images/${names.size + 1}.${type}`;
    await zip.add(name, bytes);
    names.add(name);
    return name;
  });
  const manifest = JSON.stringify({ format: FORMAT, version: VERSION, createdAt, ...packed });
  // A backup that could not be restored must fail now, not on the day it is needed.
  const checked = parseManifest(JSON.parse(manifest), names);
  await zip.add(MANIFEST, new TextEncoder().encode(manifest));
  await zip.finish();
  return checked.summary;
}

/** Checks the whole file: structure, checksums, every row and every photo. */
export async function readArchive(source: ByteSource): Promise<Backup> {
  try {
    const images = await openZip(source);
    const manifest = images?.get(MANIFEST);
    if (!images || !manifest) throw new BackupError(FOREIGN);
    const json: unknown = JSON.parse(new TextDecoder().decode(await readEntry(source, manifest)));
    images.delete(MANIFEST);
    const backup = parseManifest(json, images);
    await mapImages(backup.contents, async (name) => {
      if (!imageType(await readEntry(source, images.get(name)!))) throw new Error(`${name} is not an image`);
      return name;
    });
    return { ...backup, images };
  } catch (error) {
    if (error instanceof BackupError) throw error;
    console.warn('Backup rejected', error);
    throw new BackupError(DAMAGED);
  }
}

type Fields = Record<string, unknown>;
type Check<T> = (value: unknown) => T;

function invalid(expected: string): never {
  throw new Error(`Invalid backup: expected ${expected}`);
}

const fields: Check<Fields> = (value) =>
  (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : invalid('an object'));
const text: Check<string> = (value) => (typeof value === 'string' ? value : invalid('text'));
const flag: Check<boolean> = (value) => (typeof value === 'boolean' ? value : invalid('true or false'));
const id: Check<string> = (value) => (/^[\w-]{1,64}$/.test(text(value)) ? (value as string) : invalid('an id'));
const hex: Check<string> = (value) => (/^#[0-9a-f]{6}$/i.test(text(value)) ? (value as string) : invalid('a colour'));
const moment: Check<string> = (value) =>
  (/^\d{4}-\d\d-\d\dT/.test(text(value)) && !Number.isNaN(Date.parse(value as string)) ? (value as string) : invalid('a time'));
const day: Check<string> = (value) =>
  (/^\d{4}-\d\d-\d\d$/.test(text(value)) && toDay(fromDay(value as string)) === value ? (value as string) : invalid('a day'));
const number = (min: number, max: number): Check<number> => (value) =>
  (typeof value === 'number' && value >= min && value <= max ? value : invalid(`a number from ${min} to ${max}`));
const positive: Check<number> = (value) => (number(0, 1e9)(value) > 0 ? (value as number) : invalid('a positive number'));
const level: Check<number> = (value) => (Number.isInteger(number(1, 5)(value)) ? (value as number) : invalid('a level'));
const nullable = <T,>(check: Check<T>): Check<T | null> => (value) => (value === null ? null : check(value));
const oneOf = <T extends string>(options: readonly T[]): Check<T> => (value) =>
  (options.includes(value as T) ? (value as T) : invalid(options.join(', ')));
const list = <T,>(check: Check<T>): Check<T[]> => (value) =>
  (Array.isArray(value) ? value.map((item) => check(item)) : invalid('a list'));

const ANCHORS = [
  'centerX', 'neckY', 'shoulderY', 'shoulderWidth', 'waistY', 'waistWidth', 'hipY', 'hipWidth', 'ankleY', 'headTopY', 'footY',
] as const satisfies readonly (keyof BodyAnchors)[];
const fraction = number(-1, 2);

/** Validates every row into fresh objects, so unknown fields never reach the database. */
function parseManifest(json: unknown, images: { has: (name: string) => boolean }): Omit<Backup, 'images'> {
  const root = fields(json);
  if (root.format !== FORMAT) throw new BackupError(FOREIGN);
  if (number(1, 1e6)(root.version) > VERSION) throw new BackupError(NEWER);

  const image: Check<string> = (value) => (images.has(text(value)) ? (value as string) : invalid('a photo of this backup'));
  const table = <T,>(value: unknown, key: keyof T, parse: (row: Fields) => T): T[] => {
    const rows = list((row) => parse(fields(row)))(value);
    return new Set(rows.map((row) => row[key])).size === rows.length ? rows : invalid('unique keys');
  };

  const furniture = table(root.furniture, 'id', (r): Furniture => ({
    id: id(r.id), name: text(r.name), room: text(r.room), image: nullable(image)(r.image), imageAspect: positive(r.imageAspect),
    widthCm: positive(r.widthCm), heightCm: positive(r.heightCm), createdAt: moment(r.createdAt),
  }));
  const rooms = new Set(furniture.map((item) => item.id));
  const slots = table(root.slots, 'id', (r): Slot => ({
    id: id(r.id), furnitureId: rooms.has(id(r.furnitureId)) ? (r.furnitureId as string) : invalid('a known piece of furniture'),
    label: text(r.label), kind: oneOf(SLOT_KINDS)(r.kind), x: fraction(r.x), y: fraction(r.y), w: fraction(r.w), h: fraction(r.h),
    capacity: number(0, 1e6)(r.capacity),
  }));
  const places = new Set(slots.map((slot) => slot.id));
  const garments = table(root.garments, 'id', (r): Garment => {
    const slotId = nullable(id)(r.slotId);
    return {
      id: id(r.id), name: text(r.name), type: oneOf(GARMENT_TYPES)(r.type), color: hex(r.color),
      secondaryColor: nullable(hex)(r.secondaryColor), pattern: oneOf(PATTERNS)(r.pattern), fabric: text(r.fabric),
      brand: text(r.brand), size: text(r.size), warmth: level(r.warmth), formality: level(r.formality),
      seasons: list(oneOf(SEASONS))(r.seasons), waterproof: flag(r.waterproof), favorite: flag(r.favorite),
      status: oneOf(GARMENT_STATUSES)(r.status), price: nullable(number(0, 1e9))(r.price), notes: text(r.notes),
      originalImage: nullable(image)(r.originalImage), image: nullable(image)(r.image), imageAspect: positive(r.imageAspect),
      slotId: slotId && places.has(slotId) ? slotId : null,
      fit: nullable((value) => {
        const fit = fields(value);
        return { dx: number(-10, 10)(fit.dx), dy: number(-10, 10)(fit.dy), scale: number(0, 100)(fit.scale) };
      })(r.fit),
      createdAt: moment(r.createdAt),
    };
  });

  // Rows that point to something deleted are dropped, exactly as the app does when it deletes it.
  const owned = new Set(garments.map((garment) => garment.id));
  const outfits = table(root.outfits, 'id', (r): Outfit => ({
    id: id(r.id), name: text(r.name), garmentIds: list(id)(r.garmentIds), favorite: flag(r.favorite),
    renderImage: nullable(image)(r.renderImage), createdAt: moment(r.createdAt),
  })).filter((outfit) => outfit.garmentIds.every((garmentId) => owned.has(garmentId)));
  const known = new Set(outfits.map((outfit) => outfit.id));
  const wearLog = table(root.wearLog, 'id', (r): WearEntry => {
    const outfitId = nullable(id)(r.outfitId);
    return {
      id: id(r.id), date: day(r.date), garmentIds: list(id)(r.garmentIds).filter((garmentId) => owned.has(garmentId)),
      outfitId: outfitId && known.has(outfitId) ? outfitId : null,
    };
  }).filter((entry) => entry.garmentIds.length > 0);
  const plans = table(root.plans, 'date', (r): PlanEntry => ({ date: day(r.date), outfitId: id(r.outfitId) }))
    .filter((plan) => known.has(plan.outfitId));

  const contents: BackupContents = {
    garments, furniture, slots, outfits, wearLog, plans,
    city: nullable((value): City => {
      const city = fields(value);
      return { name: text(city.name), latitude: number(-90, 90)(city.latitude), longitude: number(-180, 180)(city.longitude) };
    })(root.city),
    body: nullable((value): BodyModel => {
      const body = fields(value);
      const anchors = fields(body.anchors);
      return {
        originalImage: image(body.originalImage), image: image(body.image), imageAspect: positive(body.imageAspect),
        anchors: Object.fromEntries(ANCHORS.map((key) => [key, fraction(anchors[key])])) as unknown as BodyAnchors,
      };
    })(root.body),
  };
  return { summary: summarize(contents, moment(root.createdAt)), contents };
}
