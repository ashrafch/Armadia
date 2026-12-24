import { describe, expect, it } from 'vitest';

import { GARMENT_TYPES } from '@/domain/types';

import { DEFAULT_ANCHORS, detectAnchors, placeGarment } from './body';
import type { Raster } from './raster';
import { person, type Pose } from './scenes';

function silhouette(offset = 0): Raster {
  const width = 300;
  const height = 400;
  const data = new Uint8ClampedArray(width * height * 4);
  const box = (x: number, y: number, l: number, t: number, w: number, h: number) =>
    x >= l + offset && x < l + w + offset && y >= t && y < t + h;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const body =
        box(x, y, 130, 20, 40, 50) || box(x, y, 105, 70, 90, 60) || box(x, y, 120, 130, 60, 60) ||
        box(x, y, 110, 190, 80, 30) || box(x, y, 112, 220, 32, 160) || box(x, y, 156, 220, 32, 160) ||
        box(x, y, 70, 100, 14, 110) || box(x, y, 216, 100, 14, 110);
      if (body) data[(y * width + x) * 4 + 3] = 255;
    }
  }
  return { width, height, data };
}

describe('detectAnchors', () => {
  it('reads widths from the silhouette and ignores detached arms', () => {
    const anchors = detectAnchors(silhouette());
    expect(anchors.centerX).toBeCloseTo(0.5, 1);
    expect(anchors.shoulderWidth).toBeCloseTo(90 / 300, 1);
    expect(anchors.waistWidth).toBeCloseTo(60 / 300, 1);
    expect(anchors.headTopY).toBeCloseTo(0.05, 2);
    expect(anchors.footY).toBeCloseTo(0.95, 2);
  });

  it('follows an off-centre body', () => {
    expect(detectAnchors(silhouette(30)).centerX).toBeCloseTo(0.6, 1);
  });

  it('falls back to defaults without a standing figure', () => {
    expect(detectAnchors({ width: 10, height: 10, data: new Uint8Array(400) })).toEqual(DEFAULT_ANCHORS);
  });
});

describe('detectAnchors on real poses', () => {
  // The drawn person: head top at 20 px, 660 px tall, shoulders 0.25, waist 0.17 and hips 0.2 of the height wide.
  const poses: [string, Pose][] = [
    ['relaxed', {}],
    ['with a hand on the hip', { arms: [[0.09, 0.12, 0, 0.26], [0.05, 0.16, 0.07, 0.32]] }],
    ['with an arm in the air', { arms: [[0.06, -0.12, 0.05, -0.27], [0.05, 0.16, 0.07, 0.32]] }],
    ['with open legs', { stance: 0.16 }],
    ['with long hair', { hair: true }],
  ];
  it.each(poses)('measures a person %s', (_, pose) => {
    const anchors = detectAnchors(person(pose));
    expect(Math.abs(anchors.centerX - 0.5)).toBeLessThan(0.015);
    expect(Math.abs(anchors.headTopY - 20 / 700)).toBeLessThan(0.01);
    expect(Math.abs(anchors.shoulderY - (20 + 660 * 0.18) / 700)).toBeLessThan(0.015);
    expect(Math.abs(anchors.shoulderWidth - (0.25 * 660) / 440)).toBeLessThan(0.03);
    expect(Math.abs(anchors.waistWidth - (0.17 * 660) / 440)).toBeLessThan(0.03);
    expect(Math.abs(anchors.hipWidth - (0.2 * 660) / 440)).toBeLessThan(0.03);
  });

  it('finds the lower shoulders of a child', () => {
    expect(Math.abs(detectAnchors(person({ neck: 0.2 })).shoulderY - (20 + 660 * 0.23) / 700)).toBeLessThan(0.015);
  });
});

describe('placeGarment', () => {
  it('keeps the proportions of every garment', () => {
    for (const type of GARMENT_TYPES) {
      const place = placeGarment(type, 0.8, DEFAULT_ANCHORS, 0.75, null);
      expect((place.width * 0.75) / place.height).toBeCloseTo(0.8, 5);
    }
  });

  it('covers the shoulders even with a narrow garment picture', () => {
    const place = placeGarment('tshirt', 0.4, DEFAULT_ANCHORS, 0.75, null);
    expect(place.width).toBeGreaterThanOrEqual(DEFAULT_ANCHORS.shoulderWidth);
  });

  it('stacks coats over sweaters over shirts over trousers over shoes', () => {
    const z = (type: Parameters<typeof placeGarment>[0]) => placeGarment(type, 1, DEFAULT_ANCHORS, 0.75, null).z;
    const order = [z('sneakers'), z('trousers'), z('shirt'), z('sweater'), z('coat')];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('applies the manual adjustment', () => {
    const base = placeGarment('coat', 0.7, DEFAULT_ANCHORS, 0.75, null);
    const moved = placeGarment('coat', 0.7, DEFAULT_ANCHORS, 0.75, { dx: 0.1, dy: -0.05, scale: 1.2 });
    expect(moved.width).toBeCloseTo(base.width * 1.2);
    expect(moved.top).toBeCloseTo(base.top - 0.05);
  });
});
