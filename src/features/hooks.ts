import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useStore, type City } from '@/data/store';
import { latestForecast, type DayForecast } from '@/data/weather';
import { toDay } from '@/domain/dates';
import type { Furniture, Garment, Slot } from '@/domain/types';

export const today = (): string => toDay(new Date());

function watchDay(changed: () => void) {
  const timer = setInterval(changed, 60_000);
  const state = AppState.addEventListener('change', changed);
  return () => {
    clearInterval(timer);
    state.remove();
  };
}

/** Today's date, also after midnight or when the app returns from the background. */
export const useToday = (): string => useSyncExternalStore(watchDay, today, today);

export function greeting(): string {
  const hour = new Date().getHours();
  return hour >= 5 && hour < 13 ? 'Buongiorno' : hour >= 13 && hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
}

interface Weather {
  days: DayForecast[];
  /** The service did not answer: these are the last known days. */
  stale: boolean;
}

export function useForecast(): Weather {
  const day = useToday();
  const city = useStore((state) => state.settings.city);
  const [result, setResult] = useState<(Weather & { city: City }) | null>(null);
  useEffect(() => {
    if (!city) return;
    let current = true;
    latestForecast(city)
      .then(({ days, stale }) => { if (current) setResult({ city, days, stale }); })
      .catch(() => { if (current) setResult({ city, days: [], stale: false }); });
    return () => { current = false; };
  }, [city, day]);
  return result && result.city === city ? result : { days: [], stale: false };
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
