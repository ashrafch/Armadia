import { GARMENT_INFO } from './catalog';
import { addDays } from './dates';
import { suggestOutfits, type Occasion } from './outfits';
import type { Garment, Season, WearEntry } from './types';

export interface TripRequest {
  garments: Garment[];
  wearLog: WearEntry[];
  startDay: string;
  days: number;
  season: Season;
  temperature: number | null;
  rain: boolean;
  occasion: Occasion;
}

export interface PackingList {
  /** One outfit per day; garments are reused across days. */
  outfits: string[][];
  garmentIds: string[];
  essentials: string[];
}

/** Packs few garments that combine into an outfit for every day. */
export function planTrip(request: TripRequest): PackingList {
  const capsule = new Map<string, Garment>();
  const tops = Math.min(request.days, 7);
  const limits: Partial<Record<string, number>> = {
    base: tops, bottom: Math.ceil(request.days / 3) + 1, full: Math.ceil(request.days / 3),
    mid: 2, outer: 1, feet: request.days > 3 ? 2 : 1, accessory: 2,
  };
  const used: Record<string, number> = {};

  const ideas = suggestOutfits({ ...request, today: request.startDay, limit: 30 });
  const add = (id: string) => {
    const garment = request.garments.find((item) => item.id === id);
    if (!garment || capsule.has(id)) return;
    const layer = GARMENT_INFO[garment.type].layer;
    if ((used[layer] ?? 0) >= (limits[layer] ?? 0)) return;
    used[layer] = (used[layer] ?? 0) + 1;
    capsule.set(id, garment);
  };
  ideas.forEach((idea) => idea.garmentIds.forEach(add));

  // Dress each day from the capsule, telling the engine what was already worn on the trip.
  const log: WearEntry[] = [];
  const outfits: string[][] = [];
  const wornOnSkin = new Set<string>();
  for (let day = 0; day < request.days; day += 1) {
    const date = addDays(request.startDay, day);
    const dress = (garments: Garment[]) => suggestOutfits({ ...request, garments, wearLog: log, today: date, limit: 1 })[0];
    const packed = [...capsule.values()];
    // Trousers last a few days, a top does not: a clean one first, a second round only when they run out.
    const best = dress(packed.filter((garment) => !wornOnSkin.has(garment.id))) ?? dress(packed);
    if (!best) break;
    outfits.push(best.garmentIds);
    log.push({ id: date, date, garmentIds: best.garmentIds, outfitId: null });
    for (const id of best.garmentIds) {
      const garment = capsule.get(id);
      if (garment && ['base', 'full'].includes(GARMENT_INFO[garment.type].layer)) wornOnSkin.add(id);
    }
  }

  const garmentIds = [...new Set(outfits.flat())];
  const { days } = request;
  const swim = (request.temperature ?? 0) >= 26 && request.garments.some((garment) => garment.type === 'swimwear');
  return {
    outfits,
    garmentIds,
    essentials: [
      `Intimo per ${days} ${days === 1 ? 'giorno' : 'giorni'}`,
      `${days} ${days === 1 ? 'paio' : 'paia'} di calze`,
      ...(days > 1 ? ['Pigiama'] : []),
      'Beauty case', 'Caricatore',
      ...(swim ? ['Costume'] : []),
      ...(request.rain ? ['Ombrello'] : []),
    ],
  };
}
