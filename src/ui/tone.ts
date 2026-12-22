import { describeHarmony } from '@/domain/harmony';

import { colors } from './theme';

const encode = (value: number) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);

function toRgb(lightness: number, chroma: number, hue: number): number[] {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** OKLCH to hex, lowering chroma until the colour fits the screen. */
export function oklch(lightness: number, chroma: number, hue: number): string {
  let rgb = toRgb(lightness, chroma, hue);
  for (let c = chroma; c > 0 && rgb.some((value) => value < -0.0001 || value > 1.0001); c -= 0.004) rgb = toRgb(lightness, c, hue);
  const channel = (value: number) => Math.round(encode(Math.max(0, Math.min(1, value))) * 255).toString(16).padStart(2, '0');
  return `#${rgb.map(channel).join('')}`;
}

export interface Tone {
  wash: string;
  soft: string;
  deep: string;
}

const BRAND_HUE = 322;
const toneOf = (hue: number): Tone => ({ wash: oklch(0.915, 0.034, hue), soft: oklch(0.85, 0.07, hue), deep: oklch(0.42, 0.09, hue) });
const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * Background for a set of garments: the hue farthest from what they wear.
 * Next to its opposite a colour looks fuller, so the clothes stand out and the stage changes with them.
 */
export function stageTone(hexes: string[]): Tone {
  // Denim and camel count as neutral for matching, yet their hue still shows on screen.
  const worn = describeHarmony(hexes).points.filter((point) => point.chroma > 0.2);
  if (worn.length === 0) return toneOf(BRAND_HUE);
  let best = BRAND_HUE;
  let distance = -1;
  for (let hue = 0; hue < 360; hue += 10) {
    const nearest = Math.min(...worn.map((point) => gap(hue, point.hue)));
    if (nearest > distance) {
      best = hue;
      distance = nearest;
    }
  }
  return toneOf(best);
}

/** Quiet background for one garment, in its own hue; neutrals get the lining of the wardrobe. */
export function garmentWash(hex: string): string {
  const [point] = describeHarmony([hex]).points;
  return point && point.chroma > 0.2 ? oklch(0.94, 0.022, point.hue) : colors.haze;
}
