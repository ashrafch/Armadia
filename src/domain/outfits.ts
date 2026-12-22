import { GARMENT_INFO } from './catalog';
import { colorName, toneOf, type Tone } from './color';
import { daysBetween } from './dates';
import { blendPairs, describeHarmony, pairHarmony } from './harmony';
import type { Garment, Layer, Season, WearEntry } from './types';

export interface Occasion {
  id: string;
  label: string;
  formality: number;
}

export const OCCASIONS: Occasion[] = [
  { id: 'everyday', label: 'Tutti i giorni', formality: 2 },
  { id: 'work', label: 'Lavoro', formality: 3.5 },
  { id: 'evening', label: 'Serata', formality: 4 },
  { id: 'ceremony', label: 'Cerimonia', formality: 5 },
  { id: 'relax', label: 'Relax', formality: 1 },
];

export interface OutfitRequest {
  garments: Garment[];
  wearLog: WearEntry[];
  today: string;
  season: Season;
  /** Perceived temperature in °C, when the weather is known. */
  temperature: number | null;
  rain: boolean;
  occasion: Occasion;
  /** Garments the user wants in every suggestion. */
  include?: string[];
  limit?: number;
}

export interface OutfitSuggestion {
  garmentIds: string[];
  score: number;
  reasons: string[];
}

const SEASON_TEMPERATURE: Record<Season, number> = { winter: 6, spring: 16, summer: 28, autumn: 14 };
const PER_LAYER = 14;
/** Below this many degrees nobody leaves the house without a coat or jacket. */
const COAT_BELOW = 12;
const BARE_SKIN_BELOW = 18;
/** Wearing the same top with the same bottom again within this many days feels like a repeat. */
const REPEAT_DAYS = 14;
/** Ideas this many points below the best one are not worth showing. */
const MAX_DROP = 18;

/**
 * Total warmth an outfit needs, summed over its garments: about 5 for a T-shirt, jeans and sneakers
 * at 22 degrees, about 14 once a jumper and a coat are on at 4 degrees.
 */
export function warmthTarget(temperature: number): number {
  return Math.max(3, Math.min(15.5, 16.4 - temperature * 0.5));
}

function lastWorn(log: WearEntry[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const entry of log) {
    for (const id of entry.garmentIds) {
      const known = result.get(id);
      if (!known || entry.date > known) result.set(id, entry.date);
    }
  }
  return result;
}

/** A garment with everything scoring needs worked out once. */
interface Piece {
  index: number;
  garment: Garment;
  layer: Layer;
  tone: Tone;
  /** 0 worn today, 1 not worn for ten days or more. */
  fresh: number;
  inSeason: boolean;
}

const isCore = (piece: Piece) => piece.layer === 'base' || piece.layer === 'bottom' || piece.layer === 'full';
const coreKey = (pieces: Piece[]) => pieces.filter(isCore).map((piece) => piece.garment.id).sort().join();

export function suggestOutfits(request: OutfitRequest): OutfitSuggestion[] {
  const temperature = request.temperature ?? SEASON_TEMPERATURE[request.season];
  const target = warmthTarget(temperature);
  const worn = lastWorn(request.wearLog);
  const required = new Set(request.include ?? []);
  const { formality } = request.occasion;

  const pieces = request.garments
    // Asking for a garment by name beats its status: it may be out of the wash by then.
    .filter((garment) => garment.status === 'available' || required.has(garment.id))
    .map((garment, index): Piece => {
      const date = worn.get(garment.id);
      return {
        index, garment, layer: GARMENT_INFO[garment.type].layer, tone: toneOf(garment.color),
        fresh: date ? Math.max(0, Math.min(1, daysBetween(date, request.today) / 10)) : 1,
        inSeason: garment.seasons.length === 0 || garment.seasons.includes(request.season),
      };
    });

  const bareInCold = ({ garment }: Piece) =>
    (garment.type === 'shorts' && temperature < BARE_SKIN_BELOW) ||
    (garment.type === 'sandals' && (temperature < BARE_SKIN_BELOW || request.rain));

  const fitness = (piece: Piece): number =>
    (piece.inSeason ? 2 : 0) - (bareInCold(piece) ? 4 : 0) - Math.abs(piece.garment.formality - formality) * 1.1 +
    piece.fresh * 1.5 + (piece.garment.favorite ? 0.6 : 0) +
    (request.rain && piece.garment.waterproof ? 3 : 0);

  const layer = (name: Layer): Piece[] => {
    const all = pieces.filter((piece) => piece.layer === name);
    const forced = all.filter((piece) => required.has(piece.garment.id));
    if (forced.length > 0) return forced;
    return all
      .map((piece) => ({ piece, value: fitness(piece) }))
      .sort((a, b) => b.value - a.value || a.piece.garment.id.localeCompare(b.piece.garment.id))
      .slice(0, PER_LAYER)
      .map(({ piece }) => piece);
  };
  const forced = (name: Layer) => pieces.some((piece) => piece.layer === name && required.has(piece.garment.id));

  const pairScores = new Map<number, number>();
  const pairScore = (a: Piece, b: Piece): number => {
    const key = a.index < b.index ? a.index * pieces.length + b.index : b.index * pieces.length + a.index;
    let score = pairScores.get(key);
    if (score === undefined) {
      const clash = a.garment.pattern !== 'solid' && b.garment.pattern !== 'solid' ? 0.3 : 0;
      score = pairHarmony(a.tone, b.tone) - clash;
      pairScores.set(key, score);
    }
    return score;
  };

  const repeated = new Set<string>();
  const byId = new Map(pieces.map((piece) => [piece.garment.id, piece]));
  for (const entry of request.wearLog) {
    const age = daysBetween(entry.date, request.today);
    if (age < 0 || age > REPEAT_DAYS) continue;
    repeated.add(coreKey(entry.garmentIds.flatMap((id) => byId.get(id) ?? [])));
  }

  const evaluate = (outfit: Piece[]) => {
    let warmth = 0;
    let gap = 0;
    let fresh = 0;
    let freshCount = 0;
    let seasonal = 0;
    let lowest = 5;
    let highest = 1;
    let extra = 0;
    let harmonySum = 0;
    let harmonyCount = 0;
    let harmonyWorst = 1;
    for (let i = 0; i < outfit.length; i += 1) {
      const piece = outfit[i];
      const { garment } = piece;
      gap += Math.abs(garment.formality - formality);
      if (piece.inSeason) seasonal += 1;
      if (piece.layer !== 'accessory') {
        warmth += garment.warmth;
        lowest = Math.min(lowest, garment.formality);
        highest = Math.max(highest, garment.formality);
      }
      // Nobody minds seeing the same coat or shoes twice in a week.
      if (isCore(piece) || piece.layer === 'mid') {
        fresh += piece.fresh;
        freshCount += 1;
      }
      if (bareInCold(piece)) extra -= 14;
      if (request.rain && garment.waterproof) extra += piece.layer === 'outer' ? 8 : piece.layer === 'feet' ? 4 : 0;
      for (let j = i + 1; j < outfit.length; j += 1) {
        const value = pairScore(piece, outfit[j]);
        harmonySum += value;
        harmonyCount += 1;
        harmonyWorst = Math.min(harmonyWorst, value);
      }
    }
    if (outfit.some((piece) => piece.garment.favorite)) extra += 3;
    fresh /= freshCount;
    const score =
      blendPairs(harmonySum, harmonyCount, harmonyWorst) * 38 - (gap / outfit.length) * 9 -
      Math.abs(warmth - target) * 3.2 + fresh * 10 + (seasonal / outfit.length) * 12 + extra -
      // A blazer over gym shorts is wrong whatever the average says.
      Math.max(0, highest - lowest - 2) * 6;
    return { score, warmth, fresh };
  };

  const feet = layer('feet');
  const mids = layer('mid');
  const outers = layer('outer');
  const accessories = layer('accessory');
  const cores: Piece[][] = [];
  if (!forced('full')) {
    const bottoms = layer('bottom');
    for (const base of layer('base')) for (const bottom of bottoms) cores.push([base, bottom]);
  }
  if (!forced('base') && !forced('bottom')) for (const full of layer('full')) cores.push([full]);

  // Adds the garment that improves the outfit most; a layer that does not help is left out.
  const extend = (outfit: Piece[], options: Piece[], mandatory: boolean): Piece[] => {
    let best = outfit;
    let bestScore = mandatory ? -Infinity : evaluate(outfit).score;
    for (const option of options) {
      const candidate = [...outfit, option];
      const { score } = evaluate(candidate);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  };

  const needsOuter = forced('outer') || temperature < COAT_BELOW || (request.rain && temperature < 22);
  const complete = cores
    .map((core) => {
      let outfit = extend(core, feet, true);
      outfit = extend(outfit, mids, forced('mid'));
      outfit = extend(outfit, outers, needsOuter);
      if (forced('accessory')) outfit = [...outfit, ...accessories];
      else if (temperature < 9) {
        outfit = extend(outfit, accessories.filter(({ garment }) => garment.type === 'scarf' || garment.type === 'hat'), false);
      }
      const result = { pieces: outfit, core: coreKey(outfit), ...evaluate(outfit) };
      if (repeated.has(result.core)) result.score -= 8;
      return result;
    })
    .sort((a, b) => b.score - a.score);

  // First outfits that share at most half of their garments. A small wardrobe runs out of those
  // quickly, so any other top and bottom combination fills the remaining places.
  const limit = request.limit ?? 5;
  const chosen: typeof complete = [];
  for (const strict of [true, false]) {
    for (const candidate of complete) {
      if (chosen.length >= limit || candidate.score < complete[0].score - MAX_DROP) break;
      const distinct = chosen.every((other) => {
        if (other.core === candidate.core) return false;
        if (!strict) return true;
        const shared = candidate.pieces.filter((piece) => !required.has(piece.garment.id) && other.pieces.includes(piece));
        return shared.length <= Math.floor((candidate.pieces.length - required.size) / 2);
      });
      if (distinct) chosen.push(candidate);
    }
  }

  return chosen.map((outfit) => ({
    garmentIds: outfit.pieces.map((piece) => piece.garment.id),
    score: Math.round(outfit.score),
    reasons: explain(outfit.pieces.map((piece) => piece.garment), outfit.warmth - target, outfit.fresh, request),
  }));
}

function explain(garments: Garment[], warmthGap: number, fresh: number, request: OutfitRequest): string[] {
  const reasons: string[] = [];
  const harmony = describeHarmony(garments.map((garment) => garment.color));
  const accent = garments.find((_, i) => !harmony.points[i].neutral);
  if (!accent) reasons.push('Tutto sui toni neutri');
  else if (harmony.kind === 'accent') reasons.push(`${colorName(accent.color)} in evidenza su base neutra`);
  else if (harmony.kind === 'monochrome') reasons.push('Tono su tono');
  else if (harmony.kind === 'analogous') reasons.push('Colori vicini che si richiamano');
  else reasons.push(harmony.score < 0.6 ? 'Colori decisi, per chi vuole osare' : 'Colori in contrasto, ma in equilibrio');

  if (request.temperature !== null) {
    const degrees = `${Math.round(request.temperature)}°`;
    if (warmthGap < -2.5) reasons.push(`Un po’ leggero per ${degrees}`);
    else if (warmthGap > 2.5) reasons.push(`Un po’ caldo per ${degrees}`);
    else reasons.push(`Adatto a ${degrees}`);
  }
  const visible = garments.filter((garment) => GARMENT_INFO[garment.type].layer !== 'accessory');
  const formality = visible.reduce((sum, garment) => sum + garment.formality, 0) / visible.length;
  if (formality < request.occasion.formality - 1.2) reasons.push('Più informale dell’occasione');
  if (request.rain) {
    const dry = garments.some((garment) => garment.waterproof && GARMENT_INFO[garment.type].layer === 'outer');
    reasons.push(dry ? 'Regge la pioggia' : 'Prendi l’ombrello');
  }
  if (fresh > 0.85 && request.wearLog.length > 0) reasons.push('Non lo metti da un po’');
  return reasons;
}
