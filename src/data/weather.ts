import { fetchWithTimeout } from './http';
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

const cache = new Map<string, { at: number; days: DayForecast[] }>();
const HOUR = 3_600_000;

export async function forecast(city: City): Promise<DayForecast[]> {
  // Two decimals are about one kilometre: enough for weather, vague enough for privacy.
  const latitude = city.latitude.toFixed(2);
  const longitude = city.longitude.toFixed(2);
  const key = `${latitude},${longitude}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < HOUR) return cached.days;

  const query = new URLSearchParams({
    latitude, longitude, timezone: 'auto', forecast_days: '14',
    daily: 'apparent_temperature_max,apparent_temperature_min,precipitation_probability_max',
  });
  const { daily } = await getJson(`https://api.open-meteo.com/v1/forecast?${query}`);
  const days: DayForecast[] = daily.time.map((date: string, index: number) => {
    const max = daily.apparent_temperature_max[index];
    const min = daily.apparent_temperature_min[index];
    // Waking hours sit closer to the maximum.
    return {
      date, max, min, temperature: min + (max - min) * 0.6,
      rain: (daily.precipitation_probability_max[index] ?? 0) >= 50,
    };
  });
  cache.set(key, { at: Date.now(), days });
  return days;
}
