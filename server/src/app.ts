import { createHash, timingSafeEqual } from 'node:crypto';

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { z } from 'zod';

import { analyzeRequest, bodyStudioRequest, garmentStudioRequest, stylistRequest, tryOnRequest } from './contract.ts';
import { NotConfiguredError, RefusedError } from './errors.ts';
import type { Images } from './images.ts';
import type { Vision } from './vision.ts';

export interface AppOptions {
  accessCode: string;
  vision: Vision;
  images: Images;
  /** Requests allowed per minute across the whole server: it caps the AI bill. */
  perMinute?: number;
  now?: () => number;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

export function createApp({ accessCode, vision, images, perMinute = 30, now = Date.now }: AppOptions) {
  if (accessCode.length < 16) throw new Error('ACCESS_CODE must have at least 16 characters');
  const expected = digest(`Bearer ${accessCode}`);
  let windowStart = 0;
  let used = 0;

  const app = new Hono();
  app.get('/health', (c) => c.json({ ok: true }));

  // The access code, not the origin, protects the API; the header is never sent by browsers on their own.
  app.use('/v1/*', cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST'] }));
  app.use('/v1/*', async (c, next) => {
    // Hashing first gives both sides the same length, as the constant-time comparison needs.
    if (!timingSafeEqual(digest(c.req.header('Authorization') ?? ''), expected)) return c.json({ error: 'unauthorized' }, 401);
    await next();
  });
  app.get('/v1/session', (c) => c.json({ ok: true }));
  app.use('/v1/*', async (c, next) => {
    if (now() - windowStart > 60_000) {
      windowStart = now();
      used = 0;
    }
    used += 1;
    if (used > perMinute) return c.json({ error: 'rate_limited' }, 429);
    await next();
  });
  app.use('/v1/*', bodyLimit({ maxSize: 40_000_000, onError: (c) => c.json({ error: 'too_large' }, 413) }));

  const route = <S extends z.ZodType>(path: string, schema: S, run: (input: z.infer<S>) => Promise<object>) => {
    app.post(path, async (c) => {
      const parsed = schema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: 'invalid_request' }, 400);
      return c.json(await run(parsed.data));
    });
  };

  route('/v1/garments/analyze', analyzeRequest, ({ image }) => vision.garment(image));
  route('/v1/garments/studio', garmentStudioRequest, async ({ image, type, background }) => ({
    image: await images.garmentStudio(image, type, background),
  }));
  route('/v1/furniture/analyze', analyzeRequest, ({ image }) => vision.furniture(image));
  route('/v1/body/studio', bodyStudioRequest, async ({ image }) => ({ image: await images.bodyStudio(image) }));
  route('/v1/try-on', tryOnRequest, async ({ body, garments }) => ({ image: await images.tryOn(body, garments) }));
  route('/v1/stylist', stylistRequest, ({ question, context, garments }) => vision.stylist(question, context, garments));

  app.onError((error, c) => {
    if (error instanceof RefusedError) return c.json({ error: 'refused' }, 422);
    if (error instanceof NotConfiguredError) return c.json({ error: 'not_configured' }, 501);
    // Only the message: request bodies hold personal photos and must never reach the logs.
    console.error(`${c.req.path}: ${error.message}`);
    return c.json({ error: 'upstream' }, 502);
  });
  return app;
}
