import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { latestForecast as LatestForecast } from './weather';

vi.mock('expo-sqlite', async () => {
  const { openTestDatabase } = await import('./testing');
  const db = openTestDatabase();
  return { openDatabaseAsync: async () => db };
});

const city = { name: 'Torino', latitude: 45.071, longitude: 7.687 };
const answer = {
  daily: {
    time: ['2026-12-22', '2026-12-23', '2026-12-24'],
    apparent_temperature_max: [8, 10, null], apparent_temperature_min: [-2, 0, null], precipitation_probability_max: [10, null, null],
  },
};
const online = vi.fn(async () => Response.json(answer));
const offline = vi.fn(async () => { throw new TypeError('Network request failed'); });

/** A new copy of the modules, as after closing and reopening the app. */
async function restart(): Promise<typeof LatestForecast> {
  vi.resetModules();
  return (await import('./weather')).latestForecast;
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 9) }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shows the last forecast with its age when offline, until it no longer covers today', async () => {
  vi.stubGlobal('fetch', online);
  let latest = await restart();
  const first = await latest(city);
  expect(first.stale).toBe(false);
  expect(first.days).toEqual([
    { date: '2026-12-22', max: 8, min: -2, temperature: 4, rain: false }, { date: '2026-12-23', max: 10, min: 0, temperature: 6, rain: false },
  ]);
  await latest(city);
  expect(online).toHaveBeenCalledTimes(1);
  // The saved copy is written after the answer: let the queue finish.
  await (await import('./database')).inOrder(async () => undefined);

  vi.stubGlobal('fetch', offline);
  vi.setSystemTime(new Date(2026, 11, 23, 9));
  latest = await restart();
  expect(await latest(city)).toEqual({ ...first, stale: true });
  await expect(latest({ ...city, latitude: 41.9 })).rejects.toThrow('Network');

  vi.setSystemTime(new Date(2026, 11, 24, 0, 1));
  await expect(latest(city)).rejects.toThrow('Network');
});
