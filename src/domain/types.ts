export const GARMENT_TYPES = [
  'tshirt', 'shirt', 'polo', 'blouse', 'top', 'sweater', 'hoodie', 'cardigan', 'blazer', 'jacket', 'coat',
  'trousers', 'jeans', 'shorts', 'skirt', 'dress', 'sneakers', 'shoes', 'boots', 'sandals',
  'bag', 'belt', 'scarf', 'hat', 'tie', 'sportswear', 'pajamas', 'underwear', 'socks', 'swimwear',
] as const;
export type GarmentType = (typeof GARMENT_TYPES)[number];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'graphic', 'other'] as const;
export type Pattern = (typeof PATTERNS)[number];

export const GARMENT_STATUSES = ['available', 'laundry', 'repair', 'lent'] as const;
export type GarmentStatus = (typeof GARMENT_STATUSES)[number];

/** Position of a garment in a dressed body, from skin outwards. */
export type Layer = 'base' | 'mid' | 'outer' | 'bottom' | 'full' | 'feet' | 'accessory' | 'private';

export const SLOT_KINDS = ['rail', 'shelf', 'drawer', 'box', 'shoes', 'hooks'] as const;
export type SlotKind = (typeof SLOT_KINDS)[number];

/** Manual correction of a garment on the user's model, in fractions of the model image. */
export interface FitAdjustment {
  dx: number;
  dy: number;
  scale: number;
}

export interface Garment {
  id: string;
  name: string;
  type: GarmentType;
  /** Dominant colour as #RRGGBB. */
  color: string;
  secondaryColor: string | null;
  pattern: Pattern;
  fabric: string;
  brand: string;
  size: string;
  /** 1 (very light) to 5 (deep winter). */
  warmth: number;
  /** 1 (sport, home) to 5 (ceremony). */
  formality: number;
  seasons: Season[];
  waterproof: boolean;
  favorite: boolean;
  status: GarmentStatus;
  price: number | null;
  notes: string;
  /** Untouched photo, kept so the garment can be processed again. */
  originalImage: string | null;
  /** Background-free image shown everywhere. */
  image: string | null;
  /** Width divided by height of `image`. */
  imageAspect: number;
  slotId: string | null;
  fit: FitAdjustment | null;
  createdAt: string;
}

export interface Outfit {
  id: string;
  name: string;
  garmentIds: string[];
  favorite: boolean;
  /** Photorealistic render, when the user asked for one. */
  renderImage: string | null;
  createdAt: string;
}

export interface WearEntry {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  garmentIds: string[];
  outfitId: string | null;
}

export interface PlanEntry {
  /** Local calendar day, YYYY-MM-DD. One outfit per day. */
  date: string;
  outfitId: string;
}

/** A physical piece of furniture photographed by the user. */
export interface Furniture {
  id: string;
  name: string;
  room: string;
  image: string | null;
  /** Width divided by height of the photo. */
  imageAspect: number;
  widthCm: number;
  heightCm: number;
  createdAt: string;
}

/** A compartment. Coordinates are fractions of the furniture photo. */
export interface Slot {
  id: string;
  furnitureId: string;
  label: string;
  kind: SlotKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Bulk units it can hold; one unit is a folded T-shirt. */
  capacity: number;
}

export interface BodyAnchors {
  /** All values are fractions of the model image (x of width, y of height). */
  centerX: number;
  neckY: number;
  shoulderY: number;
  shoulderWidth: number;
  waistY: number;
  waistWidth: number;
  hipY: number;
  hipWidth: number;
  ankleY: number;
  headTopY: number;
  footY: number;
}

export interface BodyModel {
  originalImage: string;
  image: string;
  imageAspect: number;
  anchors: BodyAnchors;
}
