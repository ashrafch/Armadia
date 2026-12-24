import { GARMENT_INFO, SLOT_LABELS } from './catalog';
import { hexToLab } from './color';
import type { Furniture, Garment, GarmentType, Season, Slot, SlotKind } from './types';

/** Estimates capacity in bulk units from the real size of a compartment. */
export function estimateCapacity(kind: SlotKind, widthCm: number, heightCm: number): number {
  const stacks = Math.max(1, Math.floor(widthCm / 28));
  const estimate = {
    rail: widthCm / 2.5,
    shelf: stacks * Math.max(2, Math.floor(Math.min(heightCm, 36) / 4)),
    box: stacks * Math.max(2, Math.floor(Math.min(heightCm, 40) / 4)),
    drawer: Math.floor(widthCm / 4) * (heightCm < 10 ? 1 : 2),
    shoes: Math.max(1, Math.floor(widthCm / 22)) * Math.max(1, Math.floor(heightCm / 16)) * 3,
    hooks: Math.floor(widthCm / 12) * 2,
  }[kind];
  return Math.max(1, Math.round(estimate));
}

export interface PlacementGroup {
  slotId: string;
  furnitureId: string;
  /** In the order they should be put in, first to last. */
  garmentIds: string[];
  instructions: string[];
}

export interface UnplacedGarment {
  garmentId: string;
  reason: string;
}

export interface StoragePlan {
  groups: PlacementGroup[];
  unplaced: UnplacedGarment[];
}

export interface PlanInput {
  garments: Garment[];
  furniture: Furniture[];
  slots: Slot[];
  season: Season;
  /** Times each garment was worn recently. */
  wearCounts: Record<string, number>;
  /** Keep garments that already have a compartment where they are. */
  keepPlaced: boolean;
}

/** 1 between hip and eye level, 0 near the floor or far overhead. In a low dresser the top drawer is the handy one. */
function reachability(slot: Slot, heightCm: number): number {
  const center = slot.kind === 'rail' ? slot.y + slot.h * 0.3 : slot.y + slot.h / 2;
  return Math.max(0, 1 - Math.abs((1 - center) * heightCm - 125) / 120);
}

/** Wool, leather and tailoring grow mould or lose their shape in damp rooms. */
const FEARS_DAMP: GarmentType[] = ['sweater', 'cardigan', 'blazer', 'coat', 'shoes', 'boots', 'bag', 'belt'];
const isDamp = (furniture: Furniture) => /bagno|cantina|garage|lavanderia|balcone|terrazz/i.test(furniture.room);

/** Whether a garment can physically live in a compartment, whatever else is in there. */
function suits(type: GarmentType, slot: Slot, heightCm: number): boolean {
  const { storage, hangCm } = GARMENT_INFO[type];
  if (!storage.includes(slot.kind)) return false;
  // A garment slightly too long brushes the bottom; one much too long ends up in a heap.
  return slot.kind !== 'rail' || slot.h * heightCm >= hangCm * 0.65;
}

/** A compartment while it is being filled. */
interface Bin {
  slot: Slot;
  furniture: Furniture;
  garments: Set<Garment>;
  types: Map<GarmentType, number>;
  free: number;
}

/** Bulk comes in tenths; without this the errors add up and the last pair of socks is refused. */
const tenths = (value: number) => Math.round(value * 10) / 10;

function move(garment: Garment, from: Bin | null, to: Bin): void {
  const { type } = garment;
  const { bulk } = GARMENT_INFO[type];
  if (from) {
    from.garments.delete(garment);
    from.types.set(type, (from.types.get(type) ?? 0) - 1);
    from.free = tenths(from.free + bulk);
  }
  to.garments.add(garment);
  to.types.set(type, (to.types.get(type) ?? 0) + 1);
  to.free = tenths(to.free - bulk);
}

/** How good a compartment is for a garment on its own. */
function placeScore(garment: Garment, { slot, furniture }: Bin, input: PlanInput): number {
  const { heightCm } = furniture;
  if (!suits(garment.type, slot, heightCm)) return -Infinity;
  const info = GARMENT_INFO[garment.type];
  let score = 40 - info.storage.indexOf(slot.kind) * 12;
  if (slot.kind === 'rail' && slot.h * heightCm < info.hangCm * 0.85) score -= 22;
  if (garment.type === 'boots' && slot.kind === 'shoes' && slot.h * heightCm < 25) score -= 30;
  if (FEARS_DAMP.includes(garment.type) && isDamp(furniture)) score -= 25;

  const inSeason = garment.seasons.length === 0 || garment.seasons.includes(input.season);
  const demand = inSeason ? Math.min(1, 0.3 + (input.wearCounts[garment.id] ?? 0) / 8) : 0;
  score += (demand - 0.3) * reachability(slot, heightCm) * 26;
  if (!inSeason && slot.kind === 'box') score += 36;

  // Heavy things belong low: safer to lift, and shelves bend less.
  if (info.bulk >= 3 && slot.kind !== 'rail') score += slot.y * 8;
  return score;
}

/** How well a type fits with what is already in a compartment, without counting one garment of type `leaving`. */
function companyScore(type: GarmentType, { slot, types }: Bin, leaving?: GarmentType): number {
  const { layer } = GARMENT_INFO[type];
  let score = 0;
  let strangers = 0;
  for (const [other, count] of types) {
    if (count - Number(other === leaving) <= 0) continue;
    const otherLayer = GARMENT_INFO[other].layer;
    // Shoes and clothes never share a compartment.
    if ((otherLayer === 'feet') !== (layer === 'feet')) return -Infinity;
    if (other === type) score = 14;
    else if (otherLayer === layer) score = Math.max(score, 4);
    else strangers += 1;
  }
  // On a rail everything stays in sight; a drawer with five kinds of things in it is a mess.
  return score - Math.min(3, strangers) * (slot.kind === 'rail' ? 1 : 7);
}

/** Same type together, light to dark. Rails go from long to short, everything else from heavy (goes in first) to light. */
function fillingOrder(kind: SlotKind) {
  const size = kind === 'rail' ? 'hangCm' : 'bulk';
  return (a: Garment, b: Garment): number =>
    a.type === b.type
      ? hexToLab(b.color).l - hexToLab(a.color).l
      : GARMENT_INFO[b.type][size] - GARMENT_INFO[a.type][size] || a.type.localeCompare(b.type);
}

/** Decides which compartment each garment should go in. */
export function planStorage(input: PlanInput): StoragePlan {
  const furnitureById = new Map(input.furniture.map((item) => [item.id, item]));
  const bins = input.slots.flatMap((slot): Bin[] => {
    const furniture = furnitureById.get(slot.furnitureId);
    return furniture ? [{ slot, furniture, garments: new Set(), types: new Map(), free: slot.capacity }] : [];
  });
  const binBySlot = new Map(bins.map((bin) => [bin.slot.id, bin]));

  const pending: Garment[] = [];
  for (const garment of input.garments) {
    const current = input.keepPlaced && garment.slotId ? binBySlot.get(garment.slotId) : undefined;
    if (current) move(garment, null, current);
    else pending.push(garment);
  }

  // The pickiest garments choose first; within a type, the most worn ones do.
  pending.sort((a, b) => {
    const infoA = GARMENT_INFO[a.type];
    const infoB = GARMENT_INFO[b.type];
    return (
      infoA.storage.length - infoB.storage.length ||
      infoB.hangCm - infoA.hangCm ||
      a.type.localeCompare(b.type) ||
      (input.wearCounts[b.id] ?? 0) - (input.wearCounts[a.id] ?? 0) ||
      a.id.localeCompare(b.id)
    );
  });

  const places = new Map(pending.map((garment) => [garment, bins.map((bin) => placeScore(garment, bin, input))]));
  const unplaced: UnplacedGarment[] = [];
  for (const garment of pending) {
    const scores = places.get(garment)!;
    let best = -1;
    let bestScore = -Infinity;
    bins.forEach((bin, i) => {
      if (bin.free < GARMENT_INFO[garment.type].bulk) return;
      const score = scores[i] + companyScore(garment.type, bin);
      if (score > bestScore) [best, bestScore] = [i, score];
    });
    if (best >= 0) move(garment, null, bins[best]);
    else unplaced.push({ garmentId: garment.id, reason: missingReason(garment.type, scores.some(Number.isFinite), bins) });
  }

  rearrange(bins, places);

  const groups = bins
    .filter((bin) => bin.garments.size > 0)
    .map(({ slot, garments }) => {
      const ordered = [...garments].sort(fillingOrder(slot.kind));
      return {
        slotId: slot.id,
        furnitureId: slot.furnitureId,
        garmentIds: ordered.map((garment) => garment.id),
        instructions: instructionsFor(slot.kind, ordered),
      };
    });

  return { groups, unplaced };
}

/**
 * The first pass is greedy, so an early garment can take a spot that suits a later one better.
 * Moving garments and swapping pairs while the total improves fixes that without searching every
 * arrangement. Garments missing from `places` stay where they are.
 */
function rearrange(bins: Bin[], places: Map<Garment, number[]>): void {
  const movable = (bin: Bin) => [...bin.garments].filter((garment) => places.has(garment));

  for (let pass = 0; pass < 3; pass += 1) {
    let improved = false;
    for (let i = 0; i < bins.length; i += 1) {
      for (let j = 0; j < bins.length; j += 1) {
        if (i === j) continue;
        const [from, to] = [bins[i], bins[j]];
        for (const a of movable(from)) {
          const placesA = places.get(a)!;
          if (placesA[j] === -Infinity) continue;
          const bulkA = GARMENT_INFO[a.type].bulk;
          const stay = placesA[i] + companyScore(a.type, from, a.type);
          if (to.free >= bulkA && placesA[j] + companyScore(a.type, to) - stay > 0.01) {
            move(a, from, to);
            improved = true;
            continue;
          }
          if (j < i) continue;
          for (const b of movable(to)) {
            const placesB = places.get(b)!;
            const growth = GARMENT_INFO[b.type].bulk - bulkA;
            if (placesB[i] === -Infinity || growth > from.free || -growth > to.free) continue;
            const gain =
              placesA[j] + companyScore(a.type, to, b.type) + placesB[i] + companyScore(b.type, from, a.type) -
              stay - placesB[j] - companyScore(b.type, to, b.type);
            if (gain <= 0.01) continue;
            move(a, from, to);
            move(b, to, from);
            improved = true;
            break;
          }
        }
      }
    }
    if (!improved) return;
  }
}

function missingReason(type: GarmentType, suitable: boolean, bins: Bin[]): string {
  const { layer, storage } = GARMENT_INFO[type];
  if (layer === 'feet' && !bins.some(({ slot }) => slot.kind === 'shoes')) return 'Serve una scarpiera, o una scatola solo per le scarpe';
  if (suitable) return 'Gli spazi adatti sono pieni';
  // The rail exists, it is just too low for this garment.
  if (storage[0] === 'rail' && bins.some(({ slot }) => slot.kind === 'rail')) return 'Serve un’asta più alta';
  return `Serve ${storage.slice(0, 2).map((kind) => SLOT_LABELS[kind].toLowerCase()).join(' o ')}`;
}

export function instructionsFor(kind: SlotKind, garments: Garment[]): string[] {
  const types = new Set(garments.map((garment) => garment.type));
  const has = (...wanted: GarmentType[]) => wanted.some((type) => types.has(type));
  const tips: string[] = [];

  switch (kind) {
    case 'rail':
      tips.push('Appendi dal più lungo al più corto, con i ganci tutti nello stesso verso.');
      if (has('coat', 'blazer', 'jacket')) tips.push('Usa grucce larghe per cappotti e giacche, così le spalle non si segnano.');
      if (has('shirt', 'blouse')) tips.push('Chiudi il primo bottone delle camicie per tenere il colletto in forma.');
      if (has('trousers')) tips.push('Piega i pantaloni lungo la riga e appendili a metà.');
      break;
    case 'shelf':
      tips.push('Piega i capi alla stessa larghezza e impila al massimo sei pezzi.');
      if (has('sweater', 'cardigan')) tips.push('Tieni la maglieria piegata: appesa si allunga.');
      if (has('bag')) tips.push('Riempi le borse con carta velina e tienile in piedi.');
      break;
    case 'drawer':
      tips.push('Piega in verticale e metti i capi in piedi, uno dietro l’altro: li vedi tutti senza spostarli.');
      if (has('underwear', 'socks')) tips.push('Separa intimo e calze con un divisorio.');
      if (has('belt', 'tie')) tips.push('Arrotola cinture e cravatte.');
      break;
    case 'box':
      tips.push('Metti via solo capi puliti e asciutti, con i più pesanti in basso.');
      if (has('sweater', 'cardigan', 'coat', 'scarf')) tips.push('Aggiungi del cedro o della lavanda: tiene lontane le tarme dalla lana.');
      tips.push('Scrivi il contenuto sull’etichetta della scatola.');
      break;
    case 'shoes':
      tips.push('Alterna punta e tacco per guadagnare spazio.');
      if (has('boots')) tips.push('Infila un tendiscarpe o del cartone negli stivali per tenerli dritti.');
      break;
    case 'hooks':
      tips.push('Un capo per gancio, con i più usati all’altezza della mano.');
      break;
  }
  return tips;
}

export function usedCapacity(garments: Garment[]): number {
  return tenths(garments.reduce((sum, garment) => sum + GARMENT_INFO[garment.type].bulk, 0));
}

/** Starting layouts for users who mark compartments by hand. */
export type SlotDraft = Pick<Slot, 'label' | 'kind' | 'x' | 'y' | 'w' | 'h'>;

export interface FurnitureTemplate {
  id: string;
  label: string;
  widthCm: number;
  heightCm: number;
  slots: SlotDraft[];
}

const column = (count: number, x: number, w: number, top: number, bottom: number, kind: SlotKind): SlotDraft[] =>
  Array.from({ length: count }, (_, index) => {
    const h = (bottom - top) / count;
    return { label: `${SLOT_LABELS[kind]} ${index + 1}`, kind, x, y: top + h * index, w, h };
  });

export const FURNITURE_TEMPLATES: FurnitureTemplate[] = [
  {
    id: 'two-doors', label: 'Armadio a due ante', widthCm: 100, heightCm: 210,
    slots: [
      { label: 'Ripiano alto', kind: 'box', x: 0.05, y: 0.04, w: 0.9, h: 0.14 },
      { label: 'Asta', kind: 'rail', x: 0.05, y: 0.2, w: 0.9, h: 0.52 },
      ...column(2, 0.05, 0.9, 0.75, 0.96, 'drawer'),
    ],
  },
  {
    id: 'four-doors', label: 'Armadio grande', widthCm: 200, heightCm: 230,
    slots: [
      { label: 'Ripiano alto sinistro', kind: 'box', x: 0.03, y: 0.03, w: 0.46, h: 0.13 },
      { label: 'Ripiano alto destro', kind: 'box', x: 0.51, y: 0.03, w: 0.46, h: 0.13 },
      { label: 'Asta lunga', kind: 'rail', x: 0.03, y: 0.18, w: 0.46, h: 0.62 },
      { label: 'Asta corta', kind: 'rail', x: 0.51, y: 0.18, w: 0.46, h: 0.36 },
      { label: 'Scarpe', kind: 'shoes', x: 0.03, y: 0.82, w: 0.46, h: 0.15 },
      ...column(2, 0.51, 0.46, 0.56, 0.76, 'shelf'),
      ...column(2, 0.51, 0.46, 0.77, 0.97, 'drawer'),
    ],
  },
  {
    id: 'dresser', label: 'Cassettiera', widthCm: 80, heightCm: 100,
    slots: column(4, 0.05, 0.9, 0.06, 0.95, 'drawer'),
  },
  {
    id: 'shelves', label: 'Scaffale', widthCm: 80, heightCm: 180,
    slots: column(5, 0.05, 0.9, 0.04, 0.96, 'shelf'),
  },
  {
    id: 'shoe-rack', label: 'Scarpiera', widthCm: 70, heightCm: 110,
    slots: column(3, 0.05, 0.9, 0.05, 0.95, 'shoes'),
  },
];
