import { describe, expect, it } from 'vitest';

import { hexToLab, hexToRgb, rgbToHex, rgbToLab } from '@/domain/color';

import { removePlainBackground } from './background';
import { assessPhoto, evenLight } from './light';
import {
  extractPalette, frameSubject, hasTransparency, keepMainSubjects, looksPatterned, refineEdges, subjectBounds, uprightAngle,
  type Raster,
} from './raster';
import { cloth, handbag, photograph, shirt, trousers, wood, type Scene, type SceneOptions } from './scenes';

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

  it('opens holes that show the wall and keeps prints of another shade', () => {
    const badge = (color: string) => draw(200, 200, (x, y) =>
      inside(x, y, 90, 90, 20, 20) ? color : inside(x, y, 50, 50, 100, 100) ? '#111111' : '#D8D4CC');
    expect(alphaAt(removePlainBackground(badge('#D8D4CC')).image, 100, 100)).toBe(0);
    expect(alphaAt(removePlainBackground(badge('#F4F4F2')).image, 100, 100)).toBe(255);
  });

  it('reports busy backgrounds as unreliable', () => {
    const colors = ['#C2242F', '#2F8A4C', '#F2D13E', '#1C2740'];
    const photo = draw(160, 160, (x, y) => colors[(Math.floor(x / 9) + Math.floor(y / 9) * 3) % 4]);
    expect(removePlainBackground(photo)).toMatchObject({ reliable: false, issue: 'busy-background' });
    expect(removePlainBackground(draw(160, 160, () => '#D8D4CC', 5))).toMatchObject({ reliable: false, issue: 'low-contrast' });
  });
});

/** Overlap between the cutout and the real silhouette, and distance of its outline from the fabric colour. */
function score(options: SceneOptions): { overlap: number; spill: number } {
  const { photo, truth }: Scene = photograph(options);
  const { image } = removePlainBackground(photo);
  refineEdges(keepMainSubjects(image));
  let shared = 0;
  let joined = 0;
  let spill = 0;
  let outline = 0;
  for (let p = 0; p < truth.length; p += 1) {
    const alpha = image.data[p * 4 + 3] / 255;
    shared += Math.min(alpha, truth[p]);
    joined += Math.max(alpha, truth[p]);
    if (alpha < 0.1 || truth[p] === 1) continue;
    const fabric = options.fabric(p % photo.width, Math.floor(p / photo.width));
    const lab = rgbToLab(image.data[p * 4], image.data[p * 4 + 1], image.data[p * 4 + 2]);
    const real = hexToLab(rgbToHex(...fabric));
    spill += alpha * Math.hypot(lab.l - real.l, lab.a - real.a, lab.b - real.b);
    outline += alpha;
  }
  return { overlap: shared / joined, spill: spill / outline };
}

describe('realistic photos', () => {
  const wall = cloth('#D8D4CC', 0.03);
  const scenes: [string, SceneOptions][] = [
    ['a grey shirt with its shadow on a wall', { shape: shirt, fabric: cloth('#8C8F94'), background: cloth('#E4E1DA', 0.03), shadow: 0.5 }],
    ['a neutral grey shirt on a white wall', { shape: shirt, fabric: cloth('#9A9A9A'), background: cloth('#E8E8E6', 0.02), shadow: 0.1 }],
    ['a black shirt with a deep shadow', { shape: shirt, fabric: cloth('#1A1A1C', 0.25), background: wall, shadow: 0.6 }],
    ['a white shirt on a light bed', { shape: shirt, fabric: cloth('#F6F5F3', 0.03), background: cloth('#DCD6CB', 0.05, 9), shadow: 0.25 }],
    ['a camel shirt on similar wood', { shape: shirt, fabric: cloth('#C9A97A'), background: wood('#B98B56') }],
    ['a bag with an open handle on wood', { shape: handbag, fabric: cloth('#1F4A36'), background: wood('#C9A070') }],
    ['jeans with a gap between the legs', { shape: trousers, fabric: cloth('#4F6B8F'), background: cloth('#D9D3C8', 0.14, 21), shadow: 0.4 }],
    ['a shirt cut by the frame in uneven light', {
      shape: (x, y) => shirt(x + 130, y - 150), fabric: cloth('#2F8A4C'), background: wall, light: (u) => 1.1 - 0.4 * u,
    }],
    ['a blue shirt in a dim, noisy room', { shape: shirt, fabric: cloth('#2348A8'), background: wall, light: () => 0.45, noise: 9 }],
  ];
  it.each(scenes)('cuts out %s', (_, options) => {
    expect(score(options).overlap).toBeGreaterThan(0.97);
  });

  it('warns when garment and background are nearly the same', () => {
    const { photo } = photograph({ shape: shirt, fabric: cloth('#F7F6F4', 0.03), background: cloth('#E9E6E0', 0.03, 9) });
    expect(removePlainBackground(photo)).toMatchObject({ reliable: true, issue: 'low-contrast' });
  });

  it('leaves no tint of the wall on the outline', () => {
    expect(score({ shape: shirt, fabric: cloth('#2348A8'), background: wall }).spill).toBeLessThan(3);
  });
});

describe('assessPhoto', () => {
  const scene = { shape: shirt, fabric: cloth('#2348A8'), background: cloth('#D8D4CC', 0.03) };
  const issues = (options: Partial<SceneOptions>) => {
    const { photo } = photograph({ ...scene, ...options });
    return assessPhoto(photo, removePlainBackground(photo).image).issues;
  };

  it('accepts a good photo, also a noisy one', () => {
    expect(issues({})).toEqual([]);
    expect(issues({ noise: 7, blur: 1 })).toEqual([]);
  });

  it('names what is wrong', () => {
    expect(issues({ light: () => 0.25 })).toEqual(['dark']);
    expect(issues({ blur: 5 })).toEqual(['blurry']);
    expect(issues({ shape: (x, y) => shirt(x + 130, y) })).toEqual(['cropped']);
  });
});

describe('evenLight', () => {
  const lit = (light: (u: number, v: number) => number, fabric = '#7A1F2B') => {
    const { photo } = photograph({ shape: shirt, fabric: cloth(fabric, 0), background: cloth('#E4E1DA', 0.02), light, noise: 1 });
    const result = evenLight(photo, removePlainBackground(photo).image, true);
    return (x: number, y: number) => result.data[(y * 640 + x) * 4];
  };

  it('keeps the colour of a dark garment in good light', () => {
    expect(Math.abs(lit(() => 1)(320, 400) - 0x7a)).toBeLessThan(5);
  });

  it('evens out light from one side and lifts a dull photo within limits', () => {
    const side = lit((u) => 1.1 - 0.4 * u);
    expect(Math.abs(side(220, 400) - side(420, 400))).toBeLessThan(5);
    const dull = lit(() => 0.7)(320, 400);
    expect(dull).toBeGreaterThan(0x7a * 0.7 * 1.1);
    expect(dull).toBeLessThanOrEqual(0x7a * 0.7 * 1.25);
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

  it('prefers the centred garment to things that enter from the sides', () => {
    const cluttered = keepMainSubjects(draw(200, 200, (x, y) =>
      inside(x, y, 70, 60, 60, 90) ? '#C2242F' : inside(x, y, 0, 0, 200, 12) || inside(x, y, 0, 150, 40, 50) ? '#6B4429' : null));
    expect(subjectBounds(cluttered)).toEqual({ x: 70, y: 60, width: 60, height: 90 });
  });

  it('smooths the steps of a low-resolution mask', () => {
    const slope = (x: number, y: number) => x > 40 + y / 3;
    const stepped = draw(200, 200, (x, y) => (slope(Math.floor(x / 3) * 3, Math.floor(y / 3) * 3) ? '#C2242F' : null));
    // Where the outline sits in every row, compared with the straight line it should follow.
    const roughness = (image: Raster) => {
      const gaps = Array.from({ length: 170 }, (_, row) => {
        const y = row + 15;
        let solid = 0;
        for (let x = 0; x < 150; x += 1) solid += alphaAt(image, x, y) / 255;
        return solid + y / 3;
      });
      const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      return Math.sqrt(gaps.reduce((sum, gap) => sum + (gap - mean) ** 2, 0) / gaps.length);
    };
    const before = roughness(stepped);
    expect(roughness(refineEdges(stepped))).toBeLessThan(before * 0.7);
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
});
