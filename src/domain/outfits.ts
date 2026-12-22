import { GARMENT_INFO } from './catalog';
import { colorHarmony, colorName, isNeutral } from './color';
import { daysBetween } from './dates';
import type { Garment, Season, WearEntry } from './types';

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

/** Total warmth an outfit needs, summed over its garments. */
export function warmthTarget(temperature: number): number {
  return Math.max(2, Math.min(13, 12.2 - temperature * 0.37));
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

const pairs = <T,>(items: T[]): [T, T][] =>
  items.flatMap((first, index) => items.slice(index + 1).map((second): [T, T] => [first, second]));

function harmonyOf(garments: Garment[]): number {
  const all = pairs(garments);
  if (all.length === 0) return 0.8;
  const scores = all.map(([a, b]) => {
    const clash = a.pattern !== 'solid' && b.pattern !== 'solid' ? 0.3 : 0;
    return colorHarmony(a.color, b.color) - clash;
  });
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  // One bad pair ruins an outfit, so the average alone would be too kind.
  return average * 0.6 + Math.min(...scores) * 0.4;
}

export function suggestOutfits(request: OutfitRequest): OutfitSuggestion[] {
  const temperature = request.temperature ?? SEASON_TEMPERATURE[request.season];
  const target = warmthTarget(temperature);
  const worn = lastWorn(request.wearLog);
  const required = new Set(request.include ?? []);
  const { formality } = request.occasion;

  const freshness = (garment: Garment): number => {
    const date = worn.get(garment.id);
    if (!date) return 1;
    return Math.max(0, Math.min(1, daysBetween(date, request.today) / 10));
  };

  const fitness = (garment: Garment): number =>
    (required.has(garment.id) ? 100 : 0) +
    (garment.seasons.length === 0 || garment.seasons.includes(request.season) ? 2 : 0) -
    Math.abs(garment.formality - formality) * 1.1 +
    freshness(garment) * 1.5 +
    (garment.favorite ? 0.6 : 0);

  const usable = request.garments.filter(
    (garment) => garment.status === 'available' && GARMENT_INFO[garment.type].layer !== 'private',
  );
  const layer = (name: string) => {
    const all = usable.filter((garment) => GARMENT_INFO[garment.type].layer === name);
    const forced = all.filter((garment) => required.has(garment.id));
    if (forced.length > 0) return forced;
    return all.sort((a, b) => fitness(b) - fitness(a) || a.id.localeCompare(b.id)).slice(0, PER_LAYER);
  };

  const forcedLayers = new Set(
    usable.filter((garment) => required.has(garment.id)).map((garment) => GARMENT_INFO[garment.type].layer),
  );
  const feet = layer('feet');
  const cores: Garment[][] = [];
  if (!forcedLayers.has('full')) {
    for (const base of layer('base')) for (const bottom of layer('bottom')) cores.push([base, bottom]);
  }
  if (!forcedLayers.has('base') && !forcedLayers.has('bottom')) {
    for (const full of layer('full')) cores.push([full]);
  }

  const evaluate = (garments: Garment[]) => {
    const warmth = garments
      .filter((garment) => GARMENT_INFO[garment.type].layer !== 'accessory')
      .reduce((sum, garment) => sum + garment.warmth, 0);
    const harmony = harmonyOf(garments);
    const formalityGap =
      garments.reduce((sum, garment) => sum + Math.abs(garment.formality - formality), 0) / garments.length;
    const fresh = garments.reduce((sum, garment) => sum + freshness(garment), 0) / garments.length;
    const favorite = garments.some((garment) => garment.favorite) ? 1 : 0;
    const seasonal =
      garments.filter((garment) => garment.seasons.length === 0 || garment.seasons.includes(request.season)).length /
      garments.length;
    const score =
      harmony * 38 - formalityGap * 9 - Math.abs(warmth - target) * 3.2 + fresh * 10 + favorite * 3 + seasonal * 12;
    return { score, warmth, harmony, fresh };
  };

  const mids = layer('mid');
  const outers = layer('outer');
  const accessories = layer('accessory');

  // Adds the garment that improves the outfit most; a layer that does not help is left out.
  const extend = (outfit: Garment[], options: Garment[], mandatory: boolean): Garment[] => {
    let best = outfit;
    let bestScore = mandatory ? -Infinity : evaluate(outfit).score;
    for (const option of options) {
      const candidate = [...outfit, option];
      const rainBonus = request.rain && option.waterproof ? 8 : 0;
      const score = evaluate(candidate).score + rainBonus;
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  };

  const complete = cores
    .flatMap((core) => (feet.length > 0 ? feet.map((shoes) => [...core, shoes]) : [core]))
    .map((garments) => ({ garments, score: evaluate(garments).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 160)
    .map(({ garments }) => {
      let outfit = extend(garments, mids, forcedLayers.has('mid'));
      outfit = extend(outfit, outers, forcedLayers.has('outer') || request.rain || temperature < 9);
      if (forcedLayers.has('accessory')) outfit = extend(outfit, accessories, true);
      else if (temperature < 9) {
        outfit = extend(outfit, accessories.filter((item) => item.type === 'scarf' || item.type === 'hat'), false);
      }
      return { garments: outfit, ...evaluate(outfit) };
    })
    .sort((a, b) => b.score - a.score);

  // Avoid near duplicates: suggestions may share at most half of their garments.
  const chosen: typeof complete = [];
  for (const candidate of complete) {
    const distinct = chosen.every((other) => {
      const shared = candidate.garments.filter(
        (garment) => !required.has(garment.id) && other.garments.includes(garment),
      ).length;
      return shared <= Math.floor((candidate.garments.length - required.size) / 2);
    });
    if (distinct) chosen.push(candidate);
    if (chosen.length >= (request.limit ?? 5)) break;
  }

  return chosen.map((outfit) => ({
    garmentIds: outfit.garments.map((garment) => garment.id),
    score: Math.round(outfit.score),
    reasons: explain(outfit.garments, outfit.warmth - target, outfit.fresh, request),
  }));
}

function explain(garments: Garment[], warmthGap: number, fresh: number, request: OutfitRequest): string[] {
  const reasons: string[] = [];
  const accents = garments.filter((garment) => !isNeutral(garment.color));
  if (accents.length === 0) reasons.push('Tutto sui toni neutri');
  else if (accents.length === 1) reasons.push(`${colorName(accents[0].color)} in evidenza su base neutra`);
  else reasons.push('Colori che si richiamano');

  if (request.temperature !== null) {
    const degrees = `${Math.round(request.temperature)}°`;
    if (warmthGap < -2.5) reasons.push(`Un po’ leggero per ${degrees}`);
    else if (warmthGap > 2.5) reasons.push(`Un po’ caldo per ${degrees}`);
    else reasons.push(`Adatto a ${degrees}`);
  }
  if (request.rain && garments.some((garment) => garment.waterproof)) reasons.push('Regge la pioggia');
  if (fresh > 0.85) reasons.push('Non lo metti da un po’');
  return reasons;
}
