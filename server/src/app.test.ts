import { serve } from '@hono/node-server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GARMENT_INFO } from '../../src/domain/catalog.ts';
import * as catalog from '../../src/domain/types.ts';
import { createApp } from './app.ts';
import * as contract from './contract.ts';
import { BusyError, NotConfiguredError, ProviderError, RefusedError } from './errors.ts';
import { createImages, readImage, type Images } from './images.ts';
import { DEFAULT_LIMITS, type Limits } from './limits.ts';
import { measure } from './picture.ts';
import { createVision, tidyGarment, type Vision } from './vision.ts';

const CODE = '7f3b2c1e-94ad-4d0e-8a6b-5c2f1e0d9b78';
const OTHER_CODE = 'c0a8e5d2-1b7f-4e39-b6c4-93d7f2a15e06';

function png(width: number, height: number) {
  const bytes = Buffer.alloc(60);
  bytes.write('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return { mediaType: 'image/png' as const, data: bytes.toString('base64') };
}
const image = png(1000, 500);
const picture: contract.Picture = { ...image, width: 1000, height: 500 };
const analysis: contract.GarmentAnalysis = {
  name: 'Camicia', type: 'shirt', color: '#FFFFFF', secondaryColor: null, pattern: 'solid', fabric: '', brand: '',
  warmth: 2, formality: 4, seasons: ['spring'], waterproof: false,
};
const idle = new AbortController().signal;

beforeEach(() => {
  for (const level of ['info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(over: { vision?: Partial<Vision>; images?: Partial<Images>; limits?: Partial<Limits>; deadline?: number; now?: () => number } = {}) {
  const vision = { garment: vi.fn(async () => analysis), detect: vi.fn(async () => []), furniture: vi.fn(), stylist: vi.fn(), ...over.vision } as Vision;
  const images = { garmentStudio: vi.fn(async () => image), bodyStudio: vi.fn(async () => image), tryOn: vi.fn(async () => image), ...over.images } as Images;
  const app = createApp({
    accessCodes: [CODE, OTHER_CODE], vision, images, limits: { ...DEFAULT_LIMITS, ...over.limits }, deadline: over.deadline, now: over.now,
  });
  const post = (path: string, body: unknown, code = CODE) => app.request(`/v1/${path}`, {
    method: 'POST', headers: { Authorization: `Bearer ${code}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { app, post, vision, images };
}

describe('access', () => {
  it('rejects missing and wrong codes before calling a provider', async () => {
    const { app, post, vision } = setup();
    expect((await app.request('/v1/session')).status).toBe(401);
    expect((await post('garments/analyze', { image }, 'wrong')).status).toBe(401);
    expect(vision.garment).not.toHaveBeenCalled();
  });
  it('refuses to start without strong codes', () => {
    for (const accessCodes of [[], [''], ['short'], ['a'.repeat(40)], [CODE, 'short']]) {
      expect(() => createApp({ accessCodes, vision: {} as Vision, images: {} as Images })).toThrow(/ACCESS_CODE/);
    }
  });
  it('limits requests per minute, for each code on its own', async () => {
    let time = 120_000;
    const { post } = setup({ limits: { perMinute: 2 }, now: () => time });
    const status = async (code = CODE) => (await post('garments/analyze', { image }, code)).status;
    expect([await status(), await status(), await status()]).toEqual([200, 200, 429]);
    expect(await status(OTHER_CODE)).toBe(200);
    time += 61_000;
    expect(await status()).toBe(200);
  });
  it('limits paid calls per day, separately for pictures and recognition', async () => {
    let time = 0;
    const { post } = setup({ limits: { daily: { image: 1, recognition: 5 } }, now: () => time });
    expect((await post('body/studio', { image: 'bad' })).status).toBe(400);
    expect((await post('body/studio', { image })).status).toBe(200);
    const refused = await post('body/studio', { image });
    expect([refused.status, await refused.json()]).toEqual([429, { error: 'daily_limit' }]);
    expect((await post('garments/analyze', { image })).status).toBe(200);
    time += 86_400_000;
    expect((await post('body/studio', { image })).status).toBe(200);
  });
  it('caps parallel requests and frees the place even after a failure', async () => {
    let fail = (_: Error) => {};
    const { post } = setup({ limits: { concurrent: 1 }, vision: { garment: () => new Promise((_, reject) => { fail = reject; }) } });
    const first = post('garments/analyze', { image });
    await vi.waitFor(async () => expect(await (await post('furniture/analyze', {})).json()).toEqual({ error: 'busy' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    fail(new ProviderError('x'));
    expect((await first).status).toBe(502);
    expect((await post('furniture/analyze', {})).status).toBe(400);
  });
  it('lets only the local preview in from a browser', async () => {
    const { app } = setup();
    const allowed = async (origin: string) => (await app.request('/v1/session', { headers: { Origin: origin, Authorization: `Bearer ${CODE}` } }))
      .headers.get('Access-Control-Allow-Origin');
    expect(await allowed('http://localhost:8081')).toBe('http://localhost:8081');
    expect(await allowed('http://localhost.evil.com')).toBeNull();
  });
});

describe('cancellation', () => {
  it('stops the provider call when the phone hangs up', async () => {
    let seen: AbortSignal | undefined;
    const { app } = setup({ vision: { garment: (_, signal) => new Promise((_resolve, reject) => {
      seen = signal;
      signal.addEventListener('abort', () => reject(signal.reason));
    }) } });
    const server = serve({ fetch: app.fetch, port: 0 });
    await vi.waitFor(() => expect(server.address()).toBeTruthy());
    const phone = new AbortController();
    const call = fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/v1/garments/analyze`, {
      method: 'POST', signal: phone.signal, headers: { Authorization: `Bearer ${CODE}` }, body: JSON.stringify({ image }),
    }).catch(() => 'hung up');
    await vi.waitFor(() => expect(seen).toBeDefined());
    phone.abort();
    expect(await call).toBe('hung up');
    await vi.waitFor(() => expect(seen!.aborted).toBe(true));
    server.close();
  });
  it('gives up at the deadline', async () => {
    const { post } = setup({ deadline: 20, vision: { garment: (_, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    }) } });
    expect((await post('garments/analyze', { image })).status).toBe(504);
  });
});

describe('routes', () => {
  it('returns the analysis', async () => {
    const response = await setup().post('garments/analyze', { image });
    expect(await response.json()).toEqual(analysis);
  });
  it('checks what a picture really is', async () => {
    const { post, vision } = setup();
    const jpeg = Buffer.from('ffd8ffe000040000ffc0001108012c019003', 'hex').toString('base64');
    expect(measure(jpeg)).toEqual({ mediaType: 'image/jpeg', width: 400, height: 300 });
    expect((await post('garments/analyze', { image: { mediaType: 'image/jpeg', data: jpeg } })).status).toBe(200);
    const bad = [
      { mediaType: 'image/gif', data: image.data }, { mediaType: 'image/jpeg', data: image.data }, { mediaType: 'image/png', data: jpeg },
      { mediaType: 'image/png', data: 'AAAA' }, { mediaType: 'image/jpeg', data: '/9j/' }, png(30_000, 30_000), png(1000, 0),
    ];
    for (const item of bad) expect((await post('garments/analyze', { image: item })).status).toBe(400);
    expect(vision.garment).toHaveBeenCalledTimes(1);
  });
  it('refuses oversized bodies', async () => {
    expect((await setup().post('stylist', { question: 'x'.repeat(500_000) })).status).toBe(413);
  });
  it('never dresses a person in private garments, the same the app calls private', async () => {
    const { post, images } = setup();
    expect([...contract.PRIVATE_TYPES].sort()).toEqual(catalog.GARMENT_TYPES.filter((type) => GARMENT_INFO[type].layer === 'private').sort());
    for (const type of contract.PRIVATE_TYPES) {
      expect((await post('try-on', { body: image, garments: [{ type: 'coat', image }, { type, image }] })).status).toBe(400);
    }
    expect((await post('try-on', { body: image, garments: [] })).status).toBe(400);
    expect(images.tryOn).not.toHaveBeenCalled();
    expect((await post('try-on', { body: image, garments: [{ type: 'coat', image }] })).status).toBe(200);
  });
  it('maps failures without leaking details to the app or the logs', async () => {
    const answer = async (error: Error) => {
      const response = await setup({ vision: { garment: async () => { throw error; } } }).post('garments/analyze', { image });
      return [response.status, await response.json()];
    };
    expect(await answer(new RefusedError('no'))).toEqual([422, { error: 'refused' }]);
    expect(await answer(new NotConfiguredError('no'))).toEqual([501, { error: 'not_configured' }]);
    expect(await answer(new BusyError('Claude 529'))).toEqual([503, { error: 'overloaded' }]);
    expect(await answer(new Error('secret detail'))).toEqual([502, { error: 'upstream' }]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret');
  });
});

describe('Claude', () => {
  const reply = (stop_reason: string, answer: unknown) => Response.json({
    id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 },
    content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text: typeof answer === 'string' ? answer : JSON.stringify(answer) }],
  });
  function fake(...replies: Response[]) {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => replies.shift()!);
    vi.stubGlobal('fetch', fetch);
    return { vision: createVision('test-key'), fetch, sent: () => JSON.parse(String(fetch.mock.calls[0]![1]!.body)) };
  }

  it('turns pixel boxes into fractions, at most 20 and never outside the photo', async () => {
    const item = { type: 'shirt', name: 'Camicia', x1: 100, y1: 50, x2: 300, y2: 1000 };
    const { vision, sent } = fake(reply('end_turn', { garments: [{ ...item, x1: 10, x2: 12 }, ...Array.from({ length: 25 }, () => item)] }));
    const found = await vision.detect(picture, idle);
    expect(found).toHaveLength(20);
    expect(found[0]).toEqual({ type: 'shirt', name: 'Camicia', box: { x: 0.1, y: 0.1, w: expect.closeTo(0.2), h: 0.9 } });
    expect(sent()).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { format: { type: 'json_schema' } } });
    expect(sent().messages[0].content[1].text).toContain('1000 pixel');
  });
  it('keeps furniture values in range', async () => {
    const box = { label: 'a', kind: 'drawer', x1: 800, y1: 250, x2: 1300, y2: 350 };
    const { vision } = fake(reply('end_turn', { name: 'x', widthCm: 9999, heightCm: 200, slots: [box, { ...box, x1: 1200 }] }));
    const result = await vision.furniture(picture, idle);
    expect(result.widthCm).toBe(600);
    expect(result.slots).toEqual([{ label: 'a', kind: 'drawer', x: 0.8, y: 0.5, w: expect.closeTo(0.2), h: expect.closeTo(0.2) }]);
  });
  it('keeps garment values in range', () => {
    expect(tidyGarment({ ...analysis, name: 'x'.repeat(500), warmth: 9, formality: 0.2, seasons: ['spring', 'spring'] }))
      .toMatchObject({ name: 'x'.repeat(80), warmth: 5, formality: 1, seasons: ['spring'] });
  });
  it('gives the stylist row numbers and maps them back', async () => {
    const garment = { name: 'Capo', type: 'shirt', color: '#FFFFFF', pattern: 'solid', warmth: 1, formality: 1, seasons: [] } as const;
    const { vision, sent } = fake(reply('end_turn', { message: 'Ecco', outfits: [
      { title: 'A', garments: [2, 1, 2, 99], why: '' }, { title: 'B', garments: [99, 1], why: '' },
    ] }));
    const garments = ['uuid-a', 'uuid-b'].map((id) => ({ ...garment, id, seasons: [] }));
    const answer = await vision.stylist({ question: 'Cena?', context: '', garments }, idle);
    expect(answer.outfits).toEqual([{ title: 'A', why: '', garmentIds: ['uuid-b', 'uuid-a'] }]);
    expect(JSON.stringify(sent())).not.toContain('uuid');
  });
  it('sends a schema failure again once, then gives up', async () => {
    const second = fake(reply('schema_enforcement_failed', '{'), reply('end_turn', analysis));
    expect(await second.vision.garment(picture, idle)).toEqual(analysis);
    const never = fake(reply('schema_enforcement_failed', ''), reply('end_turn', '{"secret'));
    await expect(never.vision.garment(picture, idle)).rejects.toThrow('Claude gave no usable answer');
    expect(never.fetch).toHaveBeenCalledTimes(2);
  });
  it('tells refusals, cut answers and overload apart', async () => {
    await expect(fake(reply('refusal', '')).vision.garment(picture, idle)).rejects.toThrow(RefusedError);
    await expect(fake(reply('max_tokens', '{')).vision.garment(picture, idle)).rejects.toThrow(ProviderError);
    const overloaded = () => Response.json({ type: 'error', error: { type: 'x', message: 'secret' } }, { status: 529, headers: { 'retry-after-ms': '1' } });
    await expect(fake(overloaded(), overloaded()).vision.garment(picture, idle)).rejects.toThrow(/^Claude 529/);
    await expect(createVision(undefined).garment(picture, idle)).rejects.toThrow(NotConfiguredError);
  });
});

describe('Gemini', () => {
  it('finds the final picture, and tells a refusal from a glitch', () => {
    const parts = [{ text: 'ok' }, { thought: true, inlineData: { mimeType: 'image/png', data: 'draft' } }, { inlineData: { mimeType: 'image/png', data: 'final' } }];
    expect(readImage({ candidates: [{ content: { parts } }] })).toEqual({ mediaType: 'image/png', data: 'final' });
    expect(() => readImage({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(RefusedError);
    expect(() => readImage({ candidates: [{ content: { parts: [{ text: 'NO' }] }, finishReason: 'STOP' }] })).toThrow(RefusedError);
    expect(() => readImage({ candidates: [{ finishReason: 'IMAGE_OTHER' }] })).toThrow(ProviderError);
  });
  it('asks not to log the photos and retries once when overloaded', async () => {
    const good = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'ok' } }] } }] };
    const replies = [new Response('', { status: 503 }), Response.json(good)];
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => replies.shift()!);
    vi.stubGlobal('fetch', fetch);
    await createImages('test-key', 'some-model').tryOn(image, [{ type: 'coat', image }], idle);
    expect(fetch).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(fetch.mock.calls[0]![1]!.body));
    expect(body.store).toBe(false);
    expect(body.contents[0].parts).toHaveLength(5);
    expect(String(fetch.mock.calls[0]![0])).not.toContain('test-key');
  });
});

it('shares its vocabulary with the app', () => {
  expect(contract.GARMENT_TYPES).toEqual(catalog.GARMENT_TYPES);
  expect(contract.SEASONS).toEqual(catalog.SEASONS);
  expect(contract.PATTERNS).toEqual(catalog.PATTERNS);
  expect(contract.SLOT_KINDS).toEqual(catalog.SLOT_KINDS);
});
