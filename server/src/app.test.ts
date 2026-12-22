import { describe, expect, it, vi } from 'vitest';

import * as catalog from '../../src/domain/types.ts';
import { createApp } from './app.ts';
import * as contract from './contract.ts';
import { NotConfiguredError, RefusedError } from './errors.ts';
import { readImage, type Images } from './images.ts';
import { tidyFurniture, tidyGarment, type Vision } from './vision.ts';

const CODE = 'a-long-enough-access-code';
const image = { mediaType: 'image/png' as const, data: 'iVBORw0KGgo'.padEnd(120, 'A') };
const analysis: contract.GarmentAnalysis = {
  name: 'Camicia', type: 'shirt', color: '#FFFFFF', secondaryColor: null, pattern: 'solid', fabric: '', brand: '',
  warmth: 2, formality: 4, seasons: ['spring'], waterproof: false,
};

function setup(over: { vision?: Partial<Vision>; images?: Partial<Images>; perMinute?: number; now?: () => number } = {}) {
  const vision = { garment: vi.fn(async () => analysis), furniture: vi.fn(), stylist: vi.fn(), ...over.vision } as Vision;
  const images = { garmentStudio: vi.fn(async () => image), bodyStudio: vi.fn(async () => image), tryOn: vi.fn(async () => image), ...over.images } as Images;
  const app = createApp({ accessCode: CODE, vision, images, perMinute: over.perMinute, now: over.now });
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
  it('refuses to start with a weak code', () => {
    expect(() => createApp({ accessCode: '', vision: {} as Vision, images: {} as Images })).toThrow(/ACCESS_CODE/);
  });
  it('limits requests per minute and recovers', async () => {
    let time = 100_000;
    const { post } = setup({ perMinute: 2, now: () => time });
    const statuses = [];
    for (let i = 0; i < 3; i += 1) statuses.push((await post('garments/analyze', { image })).status);
    expect(statuses).toEqual([200, 200, 429]);
    time += 61_000;
    expect((await post('garments/analyze', { image })).status).toBe(200);
  });
});

describe('routes', () => {
  it('returns the analysis', async () => {
    const response = await setup().post('garments/analyze', { image });
    expect(await response.json()).toEqual(analysis);
  });
  it('validates input', async () => {
    const { post } = setup();
    expect((await post('garments/analyze', { image: { mediaType: 'image/gif', data: 'x' } })).status).toBe(400);
    expect((await post('try-on', { body: image, garments: [] })).status).toBe(400);
  });
  it('never dresses a person in underwear or swimwear', async () => {
    const { post, images } = setup();
    for (const type of ['underwear', 'swimwear', 'pajamas']) {
      expect((await post('try-on', { body: image, garments: [{ type, name: 'x', image }] })).status).toBe(400);
    }
    expect(images.tryOn).not.toHaveBeenCalled();
    expect((await post('try-on', { body: image, garments: [{ type: 'coat', name: 'x', image }] })).status).toBe(200);
  });
  it('maps provider failures without leaking details', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const status = async (error: Error) => {
      const response = await setup({ vision: { garment: async () => { throw error; } } }).post('garments/analyze', { image });
      return [response.status, await response.text()];
    };
    expect(await status(new RefusedError('no'))).toEqual([422, '{"error":"refused"}']);
    expect(await status(new NotConfiguredError('no'))).toEqual([501, '{"error":"not_configured"}']);
    expect(await status(new Error('secret detail'))).toEqual([502, '{"error":"upstream"}']);
    log.mockRestore();
  });
});

describe('provider answers', () => {
  it('keeps values in range', () => {
    expect(tidyGarment({ ...analysis, warmth: 9, formality: 0.2, seasons: ['spring', 'spring'] })).toMatchObject({ warmth: 5, formality: 1, seasons: ['spring'] });
    const tidy = tidyFurniture({ name: 'x', widthCm: 9999, heightCm: 200, slots: [
      { label: 'a', kind: 'drawer', x: 0.8, y: 0.5, w: 0.5, h: 0.2 }, { label: 'b', kind: 'shelf', x: 1.2, y: 0, w: 0.5, h: 0.2 },
    ] });
    expect(tidy.widthCm).toBe(600);
    expect(tidy.slots).toHaveLength(1);
    expect(tidy.slots[0]!.w).toBeCloseTo(0.2);
  });
  it('finds the image and treats its absence as a refusal', () => {
    const parts = [{ text: 'ok' }, { thought: true, inlineData: { mimeType: 'image/png', data: 'draft' } }, { inlineData: { mimeType: 'image/png', data: 'final' } }];
    expect(readImage({ candidates: [{ content: { parts } }] })).toEqual({ mediaType: 'image/png', data: 'final' });
    expect(() => readImage({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(RefusedError);
  });
});

it('shares its vocabulary with the app', () => {
  expect(contract.GARMENT_TYPES).toEqual(catalog.GARMENT_TYPES);
  expect(contract.SEASONS).toEqual(catalog.SEASONS);
  expect(contract.PATTERNS).toEqual(catalog.PATTERNS);
  expect(contract.SLOT_KINDS).toEqual(catalog.SLOT_KINDS);
});
