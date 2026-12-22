import { GARMENT_INFO } from './catalog';
import { addDays, daysBetween, seasonOf } from './dates';
import type { Garment, GarmentType, WearEntry } from './types';

export function wearCounts(log: WearEntry[], since?: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of log) {
    if (since && entry.date < since) continue;
    for (const id of entry.garmentIds) counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

export interface WardrobeInsights {
  total: number;
  value: number;
  /** Share of garments worn in the last 90 days, 0 to 1. */
  activeShare: number;
  mostWorn: { garment: Garment; count: number }[];
  /** Owned for 90 days or more, not worn since, and in season for the last month: a coat is not forgotten in July. */
  forgotten: Garment[];
  bestValue: { garment: Garment; costPerWear: number }[];
  byType: { type: GarmentType; count: number }[];
}

export function wardrobeInsights(garments: Garment[], log: WearEntry[], today: string): WardrobeInsights {
  const all = wearCounts(log);
  const recent = new Set(
    log.filter((entry) => daysBetween(entry.date, today) <= 90).flatMap((entry) => entry.garmentIds),
  );
  const tracked = garments.filter((garment) => GARMENT_INFO[garment.type].layer !== 'private');
  const lately = [seasonOf(today), seasonOf(addDays(today, -30))];
  const types = new Map<GarmentType, number>();
  for (const garment of garments) types.set(garment.type, (types.get(garment.type) ?? 0) + 1);

  return {
    total: garments.length,
    value: garments.reduce((sum, garment) => sum + (garment.price ?? 0), 0),
    activeShare: tracked.length ? tracked.filter((garment) => recent.has(garment.id)).length / tracked.length : 0,
    mostWorn: tracked
      .filter((garment) => all[garment.id])
      .map((garment) => ({ garment, count: all[garment.id] }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    forgotten: tracked.filter(
      (garment) =>
        !recent.has(garment.id) && daysBetween(garment.createdAt.slice(0, 10), today) >= 90 &&
        (garment.seasons.length === 0 || lately.every((season) => garment.seasons.includes(season))),
    ),
    bestValue: tracked
      .filter((garment) => garment.price && all[garment.id])
      .map((garment) => ({ garment, costPerWear: (garment.price ?? 0) / all[garment.id] }))
      .sort((a, b) => a.costPerWear - b.costPerWear)
      .slice(0, 5),
    byType: [...types].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
  };
}
