import { describe, expect, it } from 'vitest';

import { hexToLab, hexToRgb } from '@/domain/color';

import {
  balanceExposure, extractPalette, frameSubject, hasTransparency, keepMainSubjects, looksPatterned, refineEdges,
  removePlainBackground, subjectBounds, uprightAngle, type Raster,
} from './raster';

type Paint = (x: number, y: number) => string | null;

function draw(width: number, height: number, paint: Paint, noise = 0): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  let seed = 7;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = paint(x, y);
      if (!color) continue;
      seed = (seed * 16807) % 2147483647;
      const jitter = ((seed / 2147483647) * 2 - 1) * noise;
      const i = (y * width + x) * 4;
      hexToRgb(color).forEach((value, c) => { data[i + c] = value + jitter; });
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

const inside = (x: number, y: number, l: number, t: number, w: number, h: number) =>
  x >= l && x < l + w && y >= t && y < t + h;
const alphaAt = (image: Raster, x: number, y: number) => image.data[(y * image.width + x) * 4 + 3];

describe('removePlainBackground', () => {
  it('isolates a garment from a noisy wall', () => {
    const photo = draw(200, 240, (x, y) => (inside(x, y, 60, 50, 80, 130) ? '#2348A8' : '#D8D4CC'), 5);
    const { image, reliable } = removePlainBackground(photo);
    expect(reliable).toBe(true);
    expect(alphaAt(image, 5, 5)).toBe(0);
    expect(alphaAt(image, 100, 100)).toBe(255);
    expect(subjectBounds(image)).toEqual({ x: 60, y: 50, width: 80, height: 130 });
  });

  it('keeps areas enclosed by the garment even if they match the wall', () => {
    const photo = draw(200, 200, (x, y) =>
      inside(x, y, 90, 90, 20, 20) ? '#D8D4CC' : inside(x, y, 50, 50, 100, 100) ? '#111111' : '#D8D4CC');
    expect(alphaAt(removePlainBackground(photo).image, 100, 100)).toBe(255);
  });

  it('reports busy backgrounds as unreliable', () => {
    const colors = ['#C2242F', '#2F8A4C', '#F2D13E', '#1C2740'];
    const photo = draw(160, 160, (x, y) => colors[(Math.floor(x / 9) + Math.floor(y / 9) * 3) % 4]);
    expect(removePlainBackground(photo).reliable).toBe(false);
  });
});

describe('subject clean-up', () => {
  it('drops specks but keeps both shoes', () => {
    const shoes = draw(200, 100, (x, y) =>
      inside(x, y, 20, 20, 60, 50) || inside(x, y, 110, 20, 60, 50) || inside(x, y, 190, 90, 4, 4) ? '#6B4429' : null);
    const cleaned = keepMainSubjects(shoes);
    expect(alphaAt(cleaned, 40, 40)).toBe(255);
    expect(alphaAt(cleaned, 130, 40)).toBe(255);
    expect(alphaAt(cleaned, 191, 91)).toBe(0);
  });

  it('softens the outline without touching the inside', () => {
    const refined = refineEdges(draw(60, 60, (x, y) => (inside(x, y, 10, 10, 40, 40) ? '#C2242F' : null)));
    expect(alphaAt(refined, 30, 30)).toBe(255);
    expect(alphaAt(refined, 10, 30)).toBeLessThan(255);
    expect(alphaAt(refined, 10, 30)).toBeGreaterThan(0);
  });

  it('detects existing cutouts', () => {
    expect(hasTransparency(draw(50, 50, () => '#FFFFFF'))).toBe(false);
    expect(hasTransparency(draw(50, 50, (x) => (x > 20 ? '#FFFFFF' : null)))).toBe(true);
  });
});

describe('framing', () => {
  const tilted = (degrees: number) => {
    const angle = (degrees * Math.PI) / 180;
    return draw(300, 300, (x, y) => {
      const dx = x - 150;
      const dy = y - 150;
      const u = dx * Math.cos(angle) + dy * Math.sin(angle);
      const v = -dx * Math.sin(angle) + dy * Math.cos(angle);
      return Math.abs(u) < 35 && Math.abs(v) < 100 ? '#4F6B8F' : null;
    });
  };

  it('straightens a tilted garment and crops around it', () => {
    const photo = tilted(9);
    const angle = uprightAngle(photo);
    expect((angle * 180) / Math.PI).toBeCloseTo(-9, 0);
    const framed = frameSubject(photo, angle, { longSide: 400, margin: 0.04 });
    expect(framed?.height).toBe(400);
    expect((framed?.width ?? 0) / 400).toBeCloseTo((70 + 16) / (200 + 16), 1);
  });

  it.each([-12, -5, 7, 15])('straightens a wide T-shirt tilted by %i degrees', (degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const shirt = draw(400, 400, (x, y) => {
      const dx = x - 200;
      const dy = y - 200;
      const u = Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle));
      const v = -dx * Math.sin(angle) + dy * Math.cos(angle);
      const trunk = u < 65 && v > -100 && v < 110;
      const sleeve = u < 125 && v > -100 + (u - 40) * 0.5 && v < -20 + (u - 65) * 0.3;
      return trunk || sleeve ? '#B22A34' : null;
    });
    expect((uprightAngle(shirt) * 180) / Math.PI).toBeCloseTo(-degrees, 0);
  });

  it('leaves strongly rotated garments and compact shapes alone', () => {
    expect(uprightAngle(tilted(35))).toBe(0);
    expect(uprightAngle(draw(100, 100, (x, y) => (inside(x, y, 20, 20, 60, 60) ? '#141414' : null)))).toBe(0);
  });

  it('honours a fixed aspect ratio and returns null without a subject', () => {
    const framed = frameSubject(tilted(0), 0, { longSide: 600, margin: 0.03, aspect: 0.75 });
    expect(framed && framed.width / framed.height).toBeCloseTo(0.75, 2);
    expect(frameSubject(draw(20, 20, () => null), 0, { longSide: 100, margin: 0 })).toBeNull();
  });
});

describe('colour', () => {
  it('finds the main and secondary colours', () => {
    const striped = draw(120, 120, (_, y) => (y % 12 < 8 ? '#FAFAFA' : '#1C2740'), 3);
    const palette = extractPalette(striped);
    expect(hexToLab(palette.primary).l).toBeGreaterThan(90);
    expect(hexToLab(palette.secondary ?? '#FFFFFF').l).toBeLessThan(25);
    expect(looksPatterned(palette, striped)).toBe(true);
  });

  it('treats shading on one fabric as one colour', () => {
    const shaded = draw(120, 120, (x) => (x < 60 ? '#B0303A' : '#9A2831'), 4);
    expect(extractPalette(shaded).secondary).toBeNull();
  });

  it('lifts dull photos within limits and keeps black garments black', () => {
    const dull = balanceExposure(draw(20, 20, () => '#969696'));
    expect(dull.data[0]).toBeGreaterThan(0x96);
    expect(dull.data[0]).toBeLessThanOrEqual(Math.ceil(0x96 * 1.18));
    expect(balanceExposure(draw(20, 20, () => '#141414')).data[0]).toBeLessThan(0x18);
  });
});
