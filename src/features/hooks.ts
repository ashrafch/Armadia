import { useEffect, useMemo, useState } from 'react';

import { useStore, type City } from '@/data/store';
import { forecast, type DayForecast } from '@/data/weather';
import { toDay } from '@/domain/dates';
import type { Furniture, Garment, Slot } from '@/domain/types';

export const today = (): string => toDay(new Date());

export function useForecast(): { days: DayForecast[]; failed: boolean } {
  const city = useStore((state) => state.settings.city);
  const [result, setResult] = useState<{ city: City; days: DayForecast[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (!city) return;
    let current = true;
    forecast(city)
      .then((days) => { if (current) setResult({ city, days, failed: false }); })
      .catch(() => { if (current) setResult({ city, days: [], failed: true }); });
    return () => { current = false; };
  }, [city]);
  return result && result.city === city ? result : { days: [], failed: false };
}

export interface Location {
  slot: Slot;
  furniture: Furniture;
}

/** Finds where a garment is kept. */
export function useLocator(): (garment: Garment) => Location | null {
  const slots = useStore((state) => state.slots);
  const furniture = useStore((state) => state.furniture);
  return useMemo(() => {
    const slotById = new Map(slots.map((slot) => [slot.id, slot]));
    const furnitureById = new Map(furniture.map((item) => [item.id, item]));
    return (garment) => {
      const slot = garment.slotId ? slotById.get(garment.slotId) : undefined;
      const item = slot && furnitureById.get(slot.furnitureId);
      return slot && item ? { slot, furniture: item } : null;
    };
  }, [slots, furniture]);
}

export const placeName = ({ furniture }: Location): string =>
  furniture.room ? `${furniture.name}, ${furniture.room.toLowerCase()}` : furniture.name;

/** Resolves ids in order, skipping garments that no longer exist. */
export function useGarments(ids: string[]): Garment[] {
  const garments = useStore((state) => state.garments);
  return useMemo(() => {
    const byId = new Map(garments.map((garment) => [garment.id, garment]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }, [garments, ids]);
}
