import { describe, expect, it } from 'vitest';

import { COLOR_SWATCHES, isNeutral } from './color';
import { describeHarmony, suggestColors, type HarmonyKind } from './harmony';

const hexOf = (name: string) => COLOR_SWATCHES.find((swatch) => swatch.name === name)!.hex;
const of = (...names: string[]) => describeHarmony(names.map(hexOf));

describe('neutrals', () => {
  it('includes what a stylist pairs with anything', () => {
    for (const name of ['Nero', 'Grigio', 'Bianco', 'Panna', 'Beige', 'Cammello', 'Marrone', 'Blu navy', 'Denim']) {
      expect(isNeutral(hexOf(name)), name).toBe(true);
    }
    // Dark, mid and washed jeans, taupe and cognac leather.
    for (const hex of ['#2B3A55', '#3B5B8C', '#8FA9C4', '#A89B8C', '#9A5B2F']) expect(isNeutral(hex), hex).toBe(true);
  });
  it('excludes real colours, pale and dark ones too', () => {
    for (const name of ['Rosso', 'Bordeaux', 'Senape', 'Giallo', 'Celeste', 'Azzurro', 'Blu', 'Rosa', 'Lilla', 'Verde scuro', 'Petrolio']) {
      expect(isNeutral(hexOf(name)), name).toBe(false);
    }
  });
});

describe('describeHarmony', () => {
  it.each<[HarmonyKind, string[]]>([
    ['neutral', ['Nero', 'Bianco', 'Denim', 'Cammello']],
    ['accent', ['Rosso', 'Blu navy', 'Bianco']],
    ['monochrome', ['Rosa', 'Bordeaux', 'Bianco']],
    ['analogous', ['Rosso', 'Senape']],
    ['analogous', ['Fucsia', 'Arancione']],
    ['complementary', ['Arancione', 'Azzurro', 'Bianco']],
    ['complementary', ['Giallo', 'Viola']],
    ['triadic', ['Rosso', 'Verde', 'Blu']],
    ['contrast', ['Rosso', 'Verde']],
  ])('recognises %s in %j', (kind, names) => {
    expect(of(...names).kind).toBe(kind);
  });

  it('ranks combinations as a stylist would', () => {
    const accent = of('Rosso', 'Blu navy', 'Bianco').score;
    expect(accent).toBeGreaterThan(of('Rosso', 'Verde', 'Bianco').score);
    expect(of('Bordeaux', 'Verde oliva').score).toBeGreaterThan(of('Rosso', 'Blu').score + 0.1);
    expect(of('Blu navy', 'Cammello').score).toBeGreaterThan(of('Blu navy', 'Nero').score);
    expect(of('Bordeaux', 'Rosa').score).toBeGreaterThan(of('Rosso', 'Rosso').score);
  });

  it('is total: no colours, one colour, every pair of colours', () => {
    expect(describeHarmony([])).toMatchObject({ score: 0, points: [] });
    expect(of('Nero').kind).toBe('neutral');
    expect(of('Rosso').kind).toBe('monochrome');
    for (const { hex: a } of COLOR_SWATCHES) {
      for (const { hex: b } of COLOR_SWATCHES) {
        const { score, label, explanation, points } = describeHarmony([a, b]);
        expect(score).toBeGreaterThan(0);
        expect(score).toBeLessThanOrEqual(1);
        expect(label.split(' ').length).toBeLessThanOrEqual(3);
        expect(explanation).toMatch(/^[A-Z].*[^!]\.$/);
        expect(points.map((point) => point.hex)).toEqual([a, b]);
        for (const { hue, chroma } of points) {
          expect(hue >= 0 && hue < 360 && chroma >= 0 && chroma <= 1).toBe(true);
        }
      }
    }
  });
});

describe('suggestColors', () => {
  it('offers neutrals next to an accent and never repeats what is there', () => {
    const [first] = suggestColors([hexOf('Rosso')]);
    expect(isNeutral(first)).toBe(true);
    expect(suggestColors([hexOf('Bianco'), hexOf('Nero')], 31)).not.toContain(hexOf('Bianco'));
  });
  it('brings a colour to an outfit of neutrals and respects the count', () => {
    expect(suggestColors(['#141414', '#8C8F94', '#FAFAFA'], 3).some((hex) => !isNeutral(hex))).toBe(true);
    expect(suggestColors([])).toHaveLength(3);
    expect(suggestColors(['#141414'], 0)).toEqual([]);
    expect(suggestColors(['#141414'], 99).length).toBeLessThanOrEqual(COLOR_SWATCHES.length);
  });
});
