import { COLOR_SWATCHES, colorName, hueDistance, toneOf, type Tone } from './color';

export type HarmonyKind = 'neutral' | 'accent' | 'monochrome' | 'analogous' | 'complementary' | 'triadic' | 'contrast';

export interface Harmony {
  kind: HarmonyKind;
  label: string;
  explanation: string;
  /** 0 to 1. */
  score: number;
  /** Position of each colour on a hue wheel: angle in degrees, chroma 0 to 1. Same order as the input. */
  points: { hex: string; hue: number; chroma: number; neutral: boolean }[];
}

const SAME_HUE = 30;
const NEAR_HUE = 75;
const OPPOSITE_HUE = 140;
/** Chroma of a colour that reads as fully vivid on fabric. */
const VIVID = 0.2;

const lightnessContrast = (a: Tone, b: Tone) => Math.min(1, Math.abs(a.l - b.l) / 0.4);

/** Navy next to black, brown next to charcoal: too close to look intended, too far to match. */
function nearMiss(a: Tone, b: Tone): boolean {
  return Math.max(a.l, b.l) < 0.5 && Math.abs(a.l - b.l) < 0.1 && Math.abs(a.c - b.c) > 0.03;
}

/** How well two garment colours sit together, from 0 to 1. */
export function pairHarmony(a: Tone, b: Tone): number {
  const contrast = lightnessContrast(a, b);
  const distance = hueDistance(a.h, b.h);
  if (a.neutral || b.neutral) {
    // Warm against cool, such as camel with navy, is what makes neutrals look chosen.
    const balance = Math.min(a.c, b.c) > 0.035 && distance >= OPPOSITE_HUE ? 0.04 : 0;
    if (a.neutral && b.neutral) return (nearMiss(a, b) ? 0.64 : 0.74) + 0.18 * contrast + balance;
    return 0.8 + 0.12 * contrast + balance;
  }
  // Muted colours forgive almost any distance; two vivid ones compete.
  const vivid = Math.min(1, Math.sqrt(a.c * b.c) / VIVID);
  if (distance <= SAME_HUE) return 0.68 + 0.18 * contrast;
  if (distance <= NEAR_HUE) return 0.72 - 0.12 * vivid + 0.06 * contrast;
  if (distance >= OPPOSITE_HUE) return 0.76 - 0.12 * vivid + 0.06 * contrast;
  return 0.7 - 0.36 * vivid + 0.06 * contrast;
}

/** One bad pair ruins an outfit, so the average alone would be too kind. */
export function blendPairs(sum: number, count: number, worst: number): number {
  return count === 0 ? 0.8 : (sum / count) * 0.6 + worst * 0.4;
}

function scoreOf(tones: Tone[]): number {
  let sum = 0;
  let count = 0;
  let worst = 1;
  for (let i = 0; i < tones.length; i += 1) {
    for (let j = i + 1; j < tones.length; j += 1) {
      const value = pairHarmony(tones[i], tones[j]);
      sum += value;
      count += 1;
      worst = Math.min(worst, value);
    }
  }
  return blendPairs(sum, count, worst);
}

/** Groups hues that sit within SAME_HUE of each other; `span` is the arc that holds them all. */
function hueGroups(hues: number[]): { centers: number[]; span: number } {
  const sorted = [...hues].sort((a, b) => a - b);
  // Counting from the hue after the widest gap means no group is cut in two at 0 degrees.
  const gapBefore = sorted.map((hue, i) => (hue - sorted.at(i - 1)! + 360) % 360);
  const start = sorted[gapBefore.indexOf(Math.max(...gapBefore))];
  const offsets = hues.map((hue) => (hue - start + 360) % 360).sort((a, b) => a - b);
  const groups: number[][] = [];
  offsets.forEach((offset, i) => {
    if (i > 0 && offset - offsets[i - 1] <= SAME_HUE) groups[groups.length - 1].push(offset);
    else groups.push([offset]);
  });
  return { centers: groups.map((group) => (group[0] + group[group.length - 1]) / 2), span: offsets[offsets.length - 1] };
}

function kindOf(tones: Tone[]): HarmonyKind {
  const accents = tones.filter((tone) => !tone.neutral);
  if (accents.length === 0) return 'neutral';
  if (accents.length === 1) return tones.length > 1 ? 'accent' : 'monochrome';
  const { centers, span } = hueGroups(accents.map((tone) => tone.h));
  if (span <= SAME_HUE) return 'monochrome';
  if (span <= NEAR_HUE) return 'analogous';
  if (centers.length === 2 && hueDistance(centers[0], centers[1]) >= OPPOSITE_HUE) return 'complementary';
  const spread = centers.every((a, i) => centers.slice(i + 1).every((b) => hueDistance(a, b) >= 85));
  return centers.length === 3 && spread ? 'triadic' : 'contrast';
}

const LABELS: Record<HarmonyKind, string> = {
  neutral: 'Tutto neutro', accent: 'Un solo accento', monochrome: 'Tono su tono', analogous: 'Colori vicini',
  complementary: 'Complementari', triadic: 'Triade', contrast: 'Contrasto',
};

const listed = (names: string[]) =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function explain(kind: HarmonyKind, hexes: string[], tones: Tone[], score: number): string {
  const names = (keep: (tone: Tone) => boolean) =>
    sentence(listed([...new Set(hexes.filter((_, i) => keep(tones[i])).map((hex) => colorName(hex).toLowerCase()))]));
  const accents = names((tone) => !tone.neutral);
  const lights = tones.map((tone) => tone.l);
  const range = Math.max(...lights) - Math.min(...lights);

  switch (kind) {
    case 'neutral': {
      if (hexes.length === 1) return `${names(() => true)} va con tutto: scegli tu se aggiungere un colore o restare sul semplice.`;
      if (tones.some((a, i) => tones.slice(i + 1).some((b) => nearMiss(a, b))) && range < 0.3) {
        return `${names(() => true)} si somigliano troppo: un capo chiaro in mezzo li stacca.`;
      }
      return range > 0.35
        ? 'Chiaro e scuro si bilanciano: semplice, pulito e difficile da sbagliare.'
        : 'Toni neutri molto vicini tra loro: tranquillo, meglio ancora se cambi un po’ i tessuti.';
    }
    case 'accent':
      return `${accents} in primo piano, il resto resta neutro e lascia spazio.`;
    case 'monochrome':
      if (hexes.length === 1) return `${accents} fa già la sua parte: con dei neutri accanto non sbagli.`;
      return range > 0.15
        ? 'Lo stesso colore in intensità diverse: allunga la figura e sembra studiato.'
        : 'Quasi lo stesso colore ovunque: funziona meglio con un tono più chiaro o più scuro in mezzo.';
    case 'analogous':
      return `${accents} sono vicini sulla ruota dei colori, quindi passano l’uno nell’altro senza stacchi.`;
    case 'complementary':
      return `${accents} sono opposti e si accendono a vicenda: dai più spazio a uno dei due.`;
    case 'triadic':
      return `${accents} sono ben distanziati sulla ruota: vivace, se uno guida e gli altri restano piccoli.`;
    case 'contrast':
      return score < 0.6
        ? `${accents} si contendono l’attenzione: tienine uno e affiancalo a un neutro.`
        : `${accents} sono lontani ma abbastanza smorzati da stare bene insieme.`;
  }
}

export function describeHarmony(hexes: string[]): Harmony {
  if (hexes.length === 0) {
    return { kind: 'neutral', label: 'Nessun colore', explanation: 'Scegli un capo e ti dico come stanno insieme i colori.', score: 0, points: [] };
  }
  const tones = hexes.map(toneOf);
  const kind = kindOf(tones);
  const score = scoreOf(tones);
  return {
    kind,
    label: hexes.length === 1 ? 'Un colore' : LABELS[kind],
    explanation: explain(kind, hexes, tones, score),
    score,
    points: hexes.map((hex, i) => ({
      hex, hue: tones[i].h, chroma: Math.min(1, tones[i].c / 0.25), neutral: tones[i].neutral,
    })),
  };
}

/** Easy to find in any shop and easy to wear, so they win when the numbers are close. */
const CLASSICS = ['Bianco', 'Panna', 'Cammello', 'Blu navy', 'Grigio', 'Bordeaux', 'Verde oliva', 'Celeste', 'Petrolio'];
const CANDIDATES = COLOR_SWATCHES.map(({ name, hex }) => {
  const tone = toneOf(hex);
  return { hex, tone, appeal: (CLASSICS.includes(name) ? 0.06 : 0) - tone.c * 0.3 };
});
/** With nothing to match yet, think of what sits next to jeans. */
const STARTING_POINT = ['#4F6B8F'];

/** Difference between two colours, 0 when identical, about 1 between black and white. */
function toneDistance(a: Tone, b: Tone): number {
  const angle = (hueDistance(a.h, b.h) * Math.PI) / 180;
  return Math.hypot(a.l - b.l, Math.sqrt(Math.max(0, a.c ** 2 + b.c ** 2 - 2 * a.c * b.c * Math.cos(angle))));
}

/** Colours that would complete the given ones, best first, at most `count`. */
export function suggestColors(hexes: string[], count = 3): string[] {
  const given = (hexes.length > 0 ? hexes : STARTING_POINT).map(toneOf);
  let options = CANDIDATES
    .filter(({ tone }) => given.every((other) => toneDistance(tone, other) > 0.1))
    .map(({ hex, tone, appeal }) => ({ hex, tone, value: scoreOf([...given, tone]) + appeal }));
  const chosen: string[] = [];
  while (chosen.length < count && options.length > 0) {
    const best = options.reduce((a, b) => (b.value > a.value ? b : a));
    chosen.push(best.hex);
    // Three shades of grey are one idea, not three.
    options = options
      .filter((option) => option !== best)
      .map((option) => ({ ...option, value: option.value - Math.max(0, 0.25 - toneDistance(option.tone, best.tone)) * 0.6 }));
  }
  return chosen;
}
