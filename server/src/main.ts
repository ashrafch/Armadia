import type { Server } from 'node:http';

import { serve } from '@hono/node-server';

import { createApp } from './app.ts';
import { createImages } from './images.ts';
import { DEFAULT_LIMITS } from './limits.ts';
import { createVision } from './vision.ts';

const { ACCESS_CODE = '', ANTHROPIC_API_KEY, GEMINI_API_KEY, GEMINI_IMAGE_MODEL, DAILY_RECOGNITIONS, DAILY_IMAGES, PORT } = process.env;

/** A limit written wrong must stop the server, not silently remove the limit. */
function count(name: string, value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be a whole number`);
  return Number(value);
}

const app = createApp({
  accessCodes: ACCESS_CODE.split(',').map((code) => code.trim()).filter(Boolean),
  vision: createVision(ANTHROPIC_API_KEY),
  images: createImages(GEMINI_API_KEY, GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image'),
  limits: {
    ...DEFAULT_LIMITS,
    daily: {
      recognition: count('DAILY_RECOGNITIONS', DAILY_RECOGNITIONS, DEFAULT_LIMITS.daily.recognition),
      image: count('DAILY_IMAGES', DAILY_IMAGES, DEFAULT_LIMITS.daily.image),
    },
  },
});

const server = serve({ fetch: app.fetch, port: count('PORT', PORT, 8787) }, ({ port }) => {
  console.log(`Armadia AI server on port ${port}`);
  if (!ANTHROPIC_API_KEY) console.warn('ANTHROPIC_API_KEY missing: recognition and stylist are off');
  if (!GEMINI_API_KEY) console.warn('GEMINI_API_KEY missing: studio pictures and try-on are off');
}) as Server;
/** Slow phones get two minutes to upload an outfit; nobody can hold a connection open longer. */
server.requestTimeout = 120_000;

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    // New connections are refused and running requests may finish, within the time hosts usually grant.
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 25_000).unref();
  });
}
