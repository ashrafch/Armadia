import { toDay } from '@/domain/dates';

import { inOrder, write } from './database';
import { fetchWithTimeout } from './http';
import { readSetting, saveSetting } from './repository';
import type { City } from './store';

export interface DayForecast {
  date: string;
  /** Mean of the perceived daily extremes, in °C. */
  temperature: number;
  min: number;
  max: number;
  rain: boolean;
}

async function getJson(url: string): Promise<any> {
  const response = await fetchWithTimeout(url, {}, 10_000);
  if (!response.ok) throw new Error(`Weather service answered ${response.status}`);
  return response.json();
}

export async function searchCities(name: string): Promise<(City & { region: string })[]> {
  const query = new URLSearchParams({ name, count: '6', language: 'it', format: 'json' });
  const body = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${query}`);
  return (body.results ?? []).map((item: any) => ({
    name: item.name,
    region: [item.admin1, item.country].filter(Boolean).join(', '),
    latitude: item.latitude,
    longitude: item.longitude,
  }));
}

interface SavedForecast {
  /** When it was downloaded, in milliseconds since 1970. */
  updatedAt: number;
  days: DayForecast[];
}

export interface Forecast extends SavedForecast {
  /** The weather service did not answer: these are the last known days. */
  stale: boolean;
}

const HOUR = 3_600_000;
const SETTING = 'forecasts';
/** Home plus the latest trips. */
const KEPT = 5;

/** Forecasts by place, also kept in the database so that they survive a restart without a connection. */
let saved: Promise<Record<string, SavedForecast>> | null = null;

function loadSaved(): Promise<Record<string, SavedForecast>> {
  saved ??= inOrder((db) => readSetting(db, SETTING))
    .then((value) => (value ?? {}) as Record<string, SavedForecast>)
    .catch(() => ({}));
  return saved;
}

/** Skips the days without values that the service may return at the end of its range. */
export function parseDays(daily: any): DayForecast[] {
  return daily.time.flatMap((date: string, index: number) => {
    const max = daily.apparent_temperature_max[index];
    const min = daily.apparent_temperature_min[index];
    if (typeof max !== 'number' || typeof min !== 'number') return [];
    // Waking hours sit closer to the maximum.
    return [{
      date, max, min, temperature: min + (max - min) * 0.6,
      rain: (daily.precipitation_probability_max?.[index] ?? 0) >= 50,
    }];
  });
}

/** The forecast with its age. Without a connection it returns the last one, as long as it still covers today. */
export async function latestForecast(city: City): Promise<Forecast> {
  // Two decimals are about one kilometre: enough for weather, vague enough for privacy.
  const latitude = city.latitude.toFixed(2);
  const longitude = city.longitude.toFixed(2);
  const key = `${latitude},${longitude}`;
  const known = await loadSaved();
  const last = known[key];
  const age = last ? Date.now() - last.updatedAt : Infinity;
  // A negative age means that the phone's clock was moved back.
  if (last && age >= 0 && age < HOUR) return { ...last, stale: false };

  try {
    const query = new URLSearchParams({
      latitude, longitude, timezone: 'auto', forecast_days: '14',
      daily: 'apparent_temperature_max,apparent_temperature_min,precipitation_probability_max',
    });
    const { daily } = await getJson(`https://api.open-meteo.com/v1/forecast?${query}`);
    const fresh: SavedForecast = { updatedAt: Date.now(), days: parseDays(daily) };
    known[key] = fresh;
    const newest = Object.entries(known).sort(([, a], [, b]) => b.updatedAt - a.updatedAt);
    for (const [old] of newest.slice(KEPT)) delete known[old];
    void write((db) => saveSetting(db, SETTING, known)).catch((error) => console.warn('Forecast not saved', error));
    return { ...fresh, stale: false };
  } catch (error) {
    if (last && last.days.some((day) => day.date >= toDay(new Date()))) return { ...last, stale: true };
    throw error;
  }
}

export const forecast = async (city: City): Promise<DayForecast[]> => (await latestForecast(city)).days;
