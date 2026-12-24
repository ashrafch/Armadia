import type { City } from '@/data/store';
import { forecast } from '@/data/weather';
import { addDays } from '@/domain/dates';

/** Average conditions over the trip, or null when it lies beyond the forecast. */
export async function fetchTripWeather(city: City, startDay: string, days: number) {
  const end = addDays(startDay, days - 1);
  const covered = (await forecast(city)).filter((day) => day.date >= startDay && day.date <= end);
  if (covered.length === 0) return null;
  return {
    temperature: covered.reduce((sum, day) => sum + day.temperature, 0) / covered.length,
    rain: covered.some((day) => day.rain),
  };
}
