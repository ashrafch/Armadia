export interface Lab {
  l: number;
  a: number;
  b: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const part = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

// The sRGB transfer curve is evaluated per pixel by the imaging code, hence the table.
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

export function rgbToLab(r: number, g: number, b: number): Lab {
  const lr = LINEAR[r & 255];
  const lg = LINEAR[g & 255];
  const lb = LINEAR[b & 255];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047);
  const y = f(0.2126 * lr + 0.7152 * lg + 0.0722 * lb);
  const z = f((0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883);
  return { l: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

export function hexToLab(hex: string): Lab {
  return rgbToLab(...hexToRgb(hex));
}

export function chroma(lab: Lab): number {
  return Math.hypot(lab.a, lab.b);
}

export function hue(lab: Lab): number {
  return ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
}

export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** Blacks, whites, greys, beiges and navy behave as neutrals in an outfit. */
export function isNeutral(hex: string): boolean {
  const lab = hexToLab(hex);
  const c = chroma(lab);
  const h = hue(lab);
  if (c < 12 || lab.l < 12) return true;
  if (h > 55 && h < 100 && c < 26) return true;
  return h > 240 && h < 310 && lab.l < 32 && c < 34;
}

/** How well two garment colours sit together, from 0 to 1. */
export function colorHarmony(first: string, second: string): number {
  const a = hexToLab(first);
  const b = hexToLab(second);
  const contrast = Math.min(1, Math.abs(a.l - b.l) / 45);
  const neutrals = Number(isNeutral(first)) + Number(isNeutral(second));
  if (neutrals === 2) return 0.72 + 0.2 * contrast;
  if (neutrals === 1) return 0.8 + 0.12 * contrast;

  const distance = hueDistance(hue(a), hue(b));
  if (distance < 28) return 0.6 + 0.25 * contrast;
  if (distance > 145) return 0.68;
  if (distance < 60) return 0.55;
  return 0.35;
}

const NAMED: [string, string][] = [
  ['Nero', '#141414'], ['Grafite', '#45484D'], ['Grigio', '#8C8F94'], ['Grigio chiaro', '#C9CBCE'],
  ['Bianco', '#FAFAFA'], ['Panna', '#F1E9D8'], ['Beige', '#D3BF9E'], ['Cammello', '#B98B56'],
  ['Marrone', '#6B4429'], ['Rosso', '#C2242F'], ['Bordeaux', '#6E1A2D'], ['Corallo', '#F0745F'],
  ['Arancione', '#EC7A1C'], ['Senape', '#C99A2A'], ['Giallo', '#F2D13E'], ['Verde oliva', '#6C7040'],
  ['Verde', '#2F8A4C'], ['Verde scuro', '#1F4A36'], ['Salvia', '#A3B79C'], ['Menta', '#A8E0CB'],
  ['Petrolio', '#17616B'], ['Turchese', '#33B5BD'], ['Celeste', '#A4CDEB'], ['Azzurro', '#4C97D8'],
  ['Blu', '#2348A8'], ['Blu navy', '#1C2740'], ['Denim', '#4F6B8F'], ['Viola', '#6E3F98'],
  ['Lilla', '#C3AEDD'], ['Rosa', '#F1B6C6'], ['Fucsia', '#D62F86'],
];
const NAMED_LAB = NAMED.map(([name, hex]) => ({ name, hex, lab: hexToLab(hex) }));

export const COLOR_SWATCHES = NAMED.map(([name, hex]) => ({ name, hex }));

export function colorName(hex: string): string {
  const lab = hexToLab(hex);
  let best = NAMED_LAB[0];
  let bestDistance = Infinity;
  for (const candidate of NAMED_LAB) {
    const d = (lab.l - candidate.lab.l) ** 2 + (lab.a - candidate.lab.a) ** 2 + (lab.b - candidate.lab.b) ** 2;
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best.name;
}
