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

const HANGABLE: SlotKind[] = ['rail'];

function kindScore(type: GarmentType, kind: SlotKind): number | null {
  const index = GARMENT_INFO[type].storage.indexOf(kind);
  return index === -1 ? null : 40 - index * 12;
}

/** 1 at eye and hand level, 0 at the very top or bottom of the furniture. */
function reachability(slot: Slot, kind: SlotKind): number {
  const center = kind === 'rail' ? slot.y + slot.h * 0.3 : slot.y + slot.h / 2;
  return Math.max(0, 1 - Math.abs(center - 0.42) / 0.55);
}

function scoreSlot(
  garment: Garment, slot: Slot, heightCm: number, input: PlanInput, neighbours: Garment[],
): number | null {
  const info = GARMENT_INFO[garment.type];
  const base = kindScore(garment.type, slot.kind);
  if (base === null) return null;

  let score = base;
  if (HANGABLE.includes(slot.kind) && slot.h * heightCm < info.hangCm * 0.8) {
    score -= info.storage[0] === 'rail' ? 22 : 30;
  }

  const inSeason = garment.seasons.length === 0 || garment.seasons.includes(input.season);
  const demand = inSeason ? Math.min(1, 0.3 + (input.wearCounts[garment.id] ?? 0) / 8) : 0;
  score += (demand - 0.3) * reachability(slot, slot.kind) * 26;
  if (!inSeason && slot.kind === 'box') score += 36;

  // Heavy things belong low: safer to lift, and shelves bend less.
  if (info.bulk >= 3 && slot.kind !== 'rail') score += slot.y * 8;

  if (neighbours.length > 0) {
    const same = neighbours.filter((other) => other.type === garment.type).length;
    score += same > 0 ? 14 : -5;
  }
  return score;
}

/** Same type together, then light to dark. */
function shelfOrder(a: Garment, b: Garment): number {
  if (a.type !== b.type) {
    const length = GARMENT_INFO[b.type].hangCm - GARMENT_INFO[a.type].hangCm;
    return length || a.type.localeCompare(b.type);
  }
  return hexToLab(b.color).l - hexToLab(a.color).l;
}

/** Decides which compartment each garment should go in. */
export function planStorage(input: PlanInput): StoragePlan {
  const furnitureById = new Map(input.furniture.map((item) => [item.id, item]));
  const contents = new Map<string, Garment[]>(input.slots.map((slot) => [slot.id, []]));
  const free = new Map(input.slots.map((slot) => [slot.id, slot.capacity]));
  const unplaced: UnplacedGarment[] = [];

  const put = (garment: Garment, slotId: string) => {
    contents.get(slotId)?.push(garment);
    free.set(slotId, (free.get(slotId) ?? 0) - GARMENT_INFO[garment.type].bulk);
  };

  const pending: Garment[] = [];
  for (const garment of input.garments) {
    if (input.keepPlaced && garment.slotId && contents.has(garment.slotId)) put(garment, garment.slotId);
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

  for (const garment of pending) {
    let best: { slotId: string; score: number } | null = null;
    let suitable = false;
    for (const slot of input.slots) {
      const furniture = furnitureById.get(slot.furnitureId);
      if (!furniture) continue;
      const score = scoreSlot(garment, slot, furniture.heightCm, input, contents.get(slot.id) ?? []);
      if (score === null) continue;
      suitable = true;
      if ((free.get(slot.id) ?? 0) < GARMENT_INFO[garment.type].bulk) continue;
      if (!best || score > best.score) best = { slotId: slot.id, score };
    }
    if (best) put(garment, best.slotId);
    else unplaced.push({ garmentId: garment.id, reason: missingReason(garment.type, suitable) });
  }

  improveBySwapping(new Set(pending), input, contents, free);

  const groups = input.slots
    .map((slot) => ({ slot, garments: contents.get(slot.id) ?? [] }))
    .filter(({ garments }) => garments.length > 0)
    .map(({ slot, garments }) => {
      const ordered = [...garments].sort(shelfOrder);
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
 * Swapping pairs while the total improves fixes that without searching every arrangement.
 */
function improveBySwapping(
  movable: Set<Garment>, input: PlanInput, contents: Map<string, Garment[]>, free: Map<string, number>,
): void {
  const furnitureById = new Map(input.furniture.map((item) => [item.id, item]));
  const score = (garment: Garment, slot: Slot, leaving: Garment | null) => {
    const neighbours = (contents.get(slot.id) ?? []).filter((other) => other !== garment && other !== leaving);
    const height = furnitureById.get(slot.furnitureId)?.heightCm ?? 0;
    return scoreSlot(garment, slot, height, input, neighbours) ?? -Infinity;
  };

  for (let pass = 0; pass < 3; pass += 1) {
    let improved = false;
    for (let i = 0; i < input.slots.length; i += 1) {
      for (let j = i + 1; j < input.slots.length; j += 1) {
        const [from, to] = [input.slots[i], input.slots[j]];
        for (const a of [...(contents.get(from.id) ?? [])]) {
          if (!movable.has(a)) continue;
          for (const b of [...(contents.get(to.id) ?? [])]) {
            if (!movable.has(b)) continue;
            const growth = GARMENT_INFO[b.type].bulk - GARMENT_INFO[a.type].bulk;
            if (growth > (free.get(from.id) ?? 0) || -growth > (free.get(to.id) ?? 0)) continue;
            const gain = score(a, to, b) + score(b, from, a) - score(a, from, null) - score(b, to, null);
            if (gain <= 0.01) continue;
            contents.set(from.id, [...(contents.get(from.id) ?? []).filter((item) => item !== a), b]);
            contents.set(to.id, [...(contents.get(to.id) ?? []).filter((item) => item !== b), a]);
            free.set(from.id, (free.get(from.id) ?? 0) - growth);
            free.set(to.id, (free.get(to.id) ?? 0) + growth);
            improved = true;
            break;
          }
        }
      }
    }
    if (!improved) return;
  }
}

function missingReason(type: GarmentType, suitable: boolean): string {
  if (suitable) return 'Gli spazi adatti sono pieni';
  const wanted = GARMENT_INFO[type].storage.slice(0, 2).map((kind) => SLOT_LABELS[kind].toLowerCase());
  return `Serve ${wanted.join(' o ')}`;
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
  return garments.reduce((sum, garment) => sum + GARMENT_INFO[garment.type].bulk, 0);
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
