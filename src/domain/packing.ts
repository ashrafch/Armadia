import { GARMENT_INFO } from './catalog';
import { OCCASIONS, suggestOutfits, type Occasion } from './outfits';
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

  const ideas = suggestOutfits({
    ...request, today: request.startDay, limit: 30, occasion: request.occasion ?? OCCASIONS[0],
  });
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
  for (let day = 0; day < request.days; day += 1) {
    const [best] = suggestOutfits({
      ...request, garments: [...capsule.values()], wearLog: log, today: request.startDay, limit: 1,
    });
    if (!best) break;
    outfits.push(best.garmentIds);
    log.push({ id: String(day), date: request.startDay, garmentIds: best.garmentIds, outfitId: null });
  }

  const garmentIds = [...new Set(outfits.flat())];
  const nights = Math.max(1, request.days);
  return {
    outfits,
    garmentIds,
    essentials: [
      `Intimo per ${nights} ${nights === 1 ? 'giorno' : 'giorni'}`,
      `${nights} ${nights === 1 ? 'paio' : 'paia'} di calze`,
      'Pigiama', 'Beauty case', 'Caricatore',
      ...(request.rain ? ['Ombrello'] : []),
    ],
  };
}
