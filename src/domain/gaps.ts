import { GARMENT_INFO } from './catalog';
import { colorName, toneOf, type Tone } from './color';
import { pairHarmony } from './harmony';
import type { Garment, GarmentType, Layer, Season } from './types';

export interface Gap {
  id: string;
  title: string;
  reason: string;
  color: string | null;
  /** New outfits it would make possible. */
  unlocks: number;
}

/** Fewer wearable garments than this say little about what is missing: more likely they are not photographed yet. */
const ENOUGH = 8;
/** A purchase that adds less than this is a wish, not a gap. */
const WORTHWHILE = 3;
/** With a garment already in the role, a second one is a gap only when the first leaves out this share of looks. */
const LEFT_OUT = 0.4;

interface Item {
  layer: Layer;
  tone: Tone;
  formality: number;
  warmth: number;
  seasons: Season[];
  patterned: boolean;
  waterproof: boolean;
}

interface Look {
  items: Item[];
  formality: number;
  seasons: Season[];
}

interface Role {
  id: string;
  title: string;
  /** Said when nothing covers the role at all. */
  reason: string;
  type: GarmentType;
  over?: Partial<Item>;
  /** Shades worth buying, the most useful first. */
  colors: string[];
  /** Looks the role is about. */
  when: (look: Look) => boolean;
  /** Garments already doing the job. */
  covers: (item: Item) => boolean;
}

const WHITE = '#FAFAFA';
const BLACK = '#141414';
const NAVY = '#1C2740';
const GREY = '#8C8F94';
const CAMEL = '#B98B56';
const BROWN = '#6B4429';

const cold = (look: Look) => look.seasons.includes('winter');

const LAYER_ROLES: Role[] = [
  {
    id: 'smart-shoes', title: 'Scarpe eleganti', type: 'shoes', colors: [BLACK, BROWN],
    reason: 'Hai capi curati, ma nessuna scarpa alla loro altezza.',
    when: (look) => look.formality >= 3, covers: (item) => item.layer === 'feet' && item.formality >= 3,
  },
  {
    id: 'everyday-shoes', title: 'Sneakers semplici', type: 'sneakers', colors: [WHITE, BLACK],
    reason: 'Per i look di tutti i giorni ti mancano delle scarpe comode.',
    when: (look) => look.formality < 3.5, covers: (item) => item.layer === 'feet' && item.formality <= 3 && item.warmth < 4,
  },
  {
    id: 'warm-layer', title: 'Un maglione', type: 'sweater', colors: [GREY, NAVY, CAMEL],
    reason: 'Sotto al cappotto ti manca uno strato caldo che stia bene con il resto.',
    when: cold, covers: (item) => item.layer === 'mid' && item.warmth >= 3,
  },
  {
    id: 'coat', title: 'Un cappotto', type: 'coat', colors: [CAMEL, NAVY, BLACK],
    reason: 'Per i giorni più freddi non hai niente di abbastanza caldo da mettere sopra.',
    when: cold, covers: (item) => item.layer === 'outer' && item.warmth >= 4,
  },
  {
    id: 'rain', title: 'Una giacca impermeabile', type: 'jacket', over: { waterproof: true }, colors: [NAVY, BLACK],
    reason: 'Quando piove non hai una giacca che regga l’acqua.',
    when: (look) => look.seasons.includes('autumn') || look.seasons.includes('spring'),
    covers: (item) => item.layer === 'outer' && item.waterproof,
  },
];

const itemOf = (garment: Garment): Item => ({
  layer: GARMENT_INFO[garment.type].layer, tone: toneOf(garment.color), formality: garment.formality,
  warmth: garment.warmth, seasons: garment.seasons, patterned: garment.pattern !== 'solid', waterproof: garment.waterproof,
});

function newItem(type: GarmentType, color: string, over?: Partial<Item>): Item {
  const { layer, formality, warmth, seasons } = GARMENT_INFO[type];
  return { layer, formality, warmth, seasons, tone: toneOf(color), patterned: false, waterproof: false, ...over };
}

function goes(a: Item, b: Item): boolean {
  return Math.abs(a.formality - b.formality) <= 2 && !(a.patterned && b.patterned) && pairHarmony(a.tone, b.tone) >= 0.6;
}

function lookOf(items: Item[]): Look {
  // No season on a garment means every season.
  const seasons = (['spring', 'summer', 'autumn', 'winter'] as const)
    .filter((season) => items.every((item) => item.seasons.length === 0 || item.seasons.includes(season)));
  return { items, seasons, formality: items.reduce((sum, item) => sum + item.formality, 0) / items.length };
}

/** At most three pieces the wardrobe really lacks, the most useful first. Often there are none. */
export function wardrobeGaps(garments: Garment[]): Gap[] {
  const items = garments.map(itemOf);
  const wearable = items.filter((item) => item.layer !== 'private' && item.layer !== 'accessory');
  if (wearable.length < ENOUGH) return [];

  const of = (layer: Layer) => wearable.filter((item) => item.layer === layer);
  const [bases, bottoms, feet] = [of('base'), of('bottom'), of('feet')];
  const pairsOf = (tops: Item[], legs: Item[]) =>
    tops.flatMap((top) => legs.filter((leg) => goes(top, leg)).map((leg) => lookOf([top, leg]))).filter((look) => look.seasons.length > 0);
  const looks = [...pairsOf(bases, bottoms), ...of('full').map((item) => lookOf([item]))];

  const best = (options: { color: string; unlocks: number }[]) =>
    options.reduce((a, b) => (b.unlocks > a.unlocks ? b : a));
  const gaps: Gap[] = [];

  for (const { id, title, reason, type, over, colors, when, covers } of LAYER_ROLES) {
    const existing = wearable.filter(covers);
    const relevant = looks.filter(when);
    // Looks nothing in the wardrobe can finish today.
    const open = relevant.filter((look) => !existing.some((item) => look.items.every((part) => goes(part, item))));
    if (existing.length > 0 && open.length < relevant.length * LEFT_OUT) continue;
    const choice = best(colors.map((color) => {
      const item = newItem(type, color, over);
      return { color, unlocks: open.filter((look) => look.items.every((part) => goes(part, item))).length };
    }));
    gaps.push({
      id, title, ...choice,
      reason: existing.length === 0 ? reason : `Quello che hai si abbina a poco: in ${colorName(choice.color).toLowerCase()} va con molto di più.`,
    });
  }

  // Tops and bottoms are a matter of proportion: one pair of trousers carries about four tops.
  const withShoes = (look: Look) => feet.length === 0 || feet.some((shoe) => look.items.every((part) => goes(part, shoe)));
  const smart = bases.filter((item) => item.formality >= 3).length * 2 > bases.length;
  if (bases.length > bottoms.length * 4) {
    const type = smart ? 'trousers' : 'jeans';
    gaps.push({
      id: 'bottom', title: smart ? 'Un paio di pantaloni' : 'Un paio di jeans',
      reason: 'Hai molti sopra e pochi sotto: un paio in più li rimette in gioco.',
      ...best((smart ? [NAVY, GREY, BLACK] : ['#4F6B8F', BLACK]).map((color) => (
        { color, unlocks: pairsOf(bases, [newItem(type, color)]).filter(withShoes).length }))),
    });
  } else if (bottoms.length > bases.length) {
    const type = bottoms.filter((item) => item.formality >= 3).length * 2 > bottoms.length ? 'shirt' : 'tshirt';
    gaps.push({
      id: 'top', title: type === 'shirt' ? 'Una camicia' : 'Una T-shirt',
      reason: 'Hai più sotto che sopra: uno in più li fa girare tutti.',
      ...best([WHITE, BLACK, GREY].map((color) => (
        { color, unlocks: pairsOf([newItem(type, color)], bottoms).filter(withShoes).length }))),
    });
  }

  return gaps.filter((gap) => gap.unlocks >= WORTHWHILE).sort((a, b) => b.unlocks - a.unlocks).slice(0, 3);
}
