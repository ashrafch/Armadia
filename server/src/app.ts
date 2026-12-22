import { createHash, timingSafeEqual } from 'node:crypto';

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { z } from 'zod';

import { analyzeRequest, bodyStudioRequest, garmentStudioRequest, stylistRequest, tryOnRequest } from './contract.ts';
import { BusyError, NotConfiguredError, ProviderError, RefusedError } from './errors.ts';
import type { Images } from './images.ts';
import { DEFAULT_LIMITS, Usage, type Kind, type Limits } from './limits.ts';
import type { Vision } from './vision.ts';

export interface AppOptions {
  /** One per person or phone: each has its own limits and can be revoked alone. */
  accessCodes: string[];
  vision: Vision;
  images: Images;
  limits?: Limits;
  /** Below the 180 seconds the app waits, so the user gets a real answer. */
  deadline?: number;
  now?: () => number;
}

const ONE_PICTURE = 8_100_000;
const OUTFIT = 32_000_000;
const TEXT = 400_000;

const digest = (value: string) => createHash('sha256').update(value).digest();
/** Long and varied enough that guessing it over the network is hopeless: that is the defence against brute force. */
const isStrong = (code: string) => code.length >= 24 && new Set(code).size >= 10;

export function createApp({ accessCodes, vision, images, limits = DEFAULT_LIMITS, deadline = 150_000, now = Date.now }: AppOptions) {
  if (accessCodes.length === 0 || !accessCodes.every(isStrong)) {
    throw new Error('ACCESS_CODE needs one or more random codes of at least 24 characters, separated by commas');
  }
  const clients = accessCodes.map((code) => ({ expected: digest(`Bearer ${code}`), usage: new Usage(limits, now) }));
  let warnedAt = 0;

  const app = new Hono<{ Variables: { usage: Usage } }>();
  app.get('/health', (c) => c.json({ ok: true }));

  // The phone app needs no CORS: only the development preview runs in a browser.
  app.use('/v1/*', cors({
    origin: (origin) => (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ? origin : null),
    allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST'],
  }));
  app.use('/v1/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    // Hashes have equal length, as the constant-time comparison needs, and every code is always compared.
    const received = digest(c.req.header('Authorization') ?? '');
    const [client] = clients.filter(({ expected }) => timingSafeEqual(received, expected));
    if (!client) {
      if (now() - warnedAt > 60_000) {
        warnedAt = now();
        console.warn('A request came with a wrong access code');
      }
      return c.json({ error: 'unauthorized' }, 401);
    }
    c.set('usage', client.usage);
    await next();
  });
  app.get('/v1/session', (c) => c.json({ ok: true }));

  function route<S extends z.ZodType>(
    path: string, kind: Kind, maxSize: number, schema: S, run: (input: z.infer<S>, signal: AbortSignal) => Promise<object>,
  ) {
    app.post(
      path,
      // Before the body is read, so that waiting uploads cannot fill the memory.
      async (c, next) => {
        const usage = c.get('usage');
        const refusal = usage.enter();
        if (refusal) return c.json({ error: refusal }, 429);
        try {
          await next();
        } finally {
          usage.leave();
        }
      },
      bodyLimit({ maxSize, onError: (c) => c.json({ error: 'too_large' }, 413) }),
      async (c) => {
        const gone = c.req.raw.signal;
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) return c.json({ error: 'invalid_request' }, 400);
        if (!c.get('usage').spend(kind)) return c.json({ error: 'daily_limit' }, 429);
        const late = AbortSignal.timeout(deadline);
        try {
          return c.json(await run(parsed.data, AbortSignal.any([gone, late])));
        } catch (error) {
          // Nobody reads this answer: the phone hung up and the provider call was cancelled with it.
          if (gone.aborted) return c.body(null, 408);
          if (late.aborted) return c.json({ error: 'timeout' }, 504);
          throw error;
        }
      },
    );
  }

  route('/v1/garments/analyze', 'recognition', ONE_PICTURE, analyzeRequest, ({ image }, signal) => vision.garment(image, signal));
  route('/v1/garments/detect', 'recognition', ONE_PICTURE, analyzeRequest, async ({ image }, signal) => ({
    garments: await vision.detect(image, signal),
  }));
  route('/v1/furniture/analyze', 'recognition', ONE_PICTURE, analyzeRequest, ({ image }, signal) => vision.furniture(image, signal));
  route('/v1/stylist', 'recognition', TEXT, stylistRequest, (request, signal) => vision.stylist(request, signal));
  route('/v1/garments/studio', 'image', ONE_PICTURE, garmentStudioRequest, async ({ image, type, background }, signal) => ({
    image: await images.garmentStudio(image, type, background, signal),
  }));
  route('/v1/body/studio', 'image', ONE_PICTURE, bodyStudioRequest, async ({ image }, signal) => ({
    image: await images.bodyStudio(image, signal),
  }));
  route('/v1/try-on', 'image', OUTFIT, tryOnRequest, async ({ body, garments }, signal) => ({
    image: await images.tryOn(body, garments, signal),
  }));

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((error, c) => {
    if (error instanceof RefusedError) return c.json({ error: 'refused' }, 422);
    if (error instanceof NotConfiguredError) return c.json({ error: 'not_configured' }, 501);
    // Unknown errors can quote the request, which holds personal photos: only their name and origin are logged.
    const known = error instanceof BusyError || error instanceof ProviderError;
    console.error(`${c.req.path}: ${known ? error.message : `${error.name} ${error.stack?.match(/\n\s+(at .+)/)?.[1] ?? ''}`}`);
    return error instanceof BusyError ? c.json({ error: 'overloaded' }, 503) : c.json({ error: 'upstream' }, 502);
  });
  return app;
}
