import { describe, expect, it } from 'vitest';

import type { Raster } from './raster';
import { handbag, person, shirt, trousers } from './scenes';
import { guessType } from './shape';

function outline(shape: (x: number, y: number) => boolean, width = 640, height = 800): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p += 1) if (shape(p % width, Math.floor(p / width))) data[p * 4 + 3] = 255;
  return { width, height, data };
}

describe('guessType', () => {
  it('recognises legs, whether the hems touch or not', () => {
    expect(guessType(outline(trousers))).toBe('trousers');
    expect(guessType(outline((x, y) => trousers(x, y) && y < 640))).toBe('trousers');
  });

  it('tells shorts from trousers', () => {
    const shorts = (x: number, y: number) => Math.abs(x - 320) < 220 && y > 200 && y < 600 && !(y > 430 && Math.abs(x - 320) < (y - 430) * 0.2);
    expect(guessType(outline(shorts))).toBe('shorts');
  });

  it('recognises a pair of shoes seen from above', () => {
    const shoe = (cx: number) => (x: number, y: number) => ((x - cx) / 95) ** 2 + ((y - 400) / 230) ** 2 < 1;
    expect(guessType(outline((x, y) => shoe(200)(x, y) || shoe(440)(x, y)))).toBe('sneakers');
  });

  it('says nothing about other outlines', () => {
    const dress = (x: number, y: number) => y > 60 && y < 740 && Math.abs(x - 320) < 80 + y * 0.2;
    const longSleeves = (x: number, y: number) => shirt(x, y) || (Math.abs(Math.abs(x - 320) - 190) < 35 && y > 250 && y < 620);
    for (const shape of [shirt, handbag, dress, longSleeves, () => false]) expect(guessType(outline(shape))).toBeNull();
  });

  it('does not take a tilted or off-centre top for anything else', () => {
    expect(guessType(outline((x, y) => shirt(x + 60, y - 40)))).toBeNull();
    expect(guessType(person({ stance: 0.02 }))).not.toBe('shorts');
  });
});
