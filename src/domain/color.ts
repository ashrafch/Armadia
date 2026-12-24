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

export function hueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** A garment colour in OKLCH, where equal steps look equal and blues do not drift to violet. */
export interface Tone {
  /** Lightness, 0 to 1. */
  l: number;
  /** Chroma, 0 to about 0.32 for the most vivid screen colours. */
  c: number;
  /** Hue in degrees. */
  h: number;
  neutral: boolean;
}

export function toneOf(hex: string): Tone {
  const [r, g, b] = hexToRgb(hex).map((value) => LINEAR[value]);
  const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const l = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short;
  const x = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const y = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  const c = Math.hypot(x, y);
  const h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return { l, c, h, neutral: behavesAsNeutral(l, c, h) };
}

/** Greys, but also the colours a stylist pairs with anything: beige to brown, navy and denim. */
function behavesAsNeutral(l: number, c: number, h: number): boolean {
  if (c < 0.035 || (l < 0.24 && c < 0.06)) return true;
  // Light warm tones turn into peach and butter sooner than camel and leather do.
  if (h > 45 && h < 98) return c < (l > 0.8 ? 0.055 : 0.105);
  if (h > 235 && h < 282) return c < (l < 0.62 ? 0.095 : 0.055);
  return false;
}

export function isNeutral(hex: string): boolean {
  return toneOf(hex).neutral;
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
