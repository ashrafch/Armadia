import type { BodyAnchors, FitAdjustment, GarmentType } from '@/domain/types';

import { median } from './background';
import { subjectBounds, type Raster } from './raster';

/** Used when the silhouette cannot be read, and for the built-in mannequin. */
export const DEFAULT_ANCHORS: BodyAnchors = {
  centerX: 0.5, headTopY: 0.04, neckY: 0.165, shoulderY: 0.2, shoulderWidth: 0.33, waistY: 0.4, waistWidth: 0.23,
  hipY: 0.5, hipWidth: 0.29, ankleY: 0.92, footY: 0.96,
};

interface Run {
  left: number;
  right: number;
}

/** Runs of solid pixels in a row, from left to right. */
function runs({ width, height, data }: Raster, y: number): Run[] {
  const row = Math.max(0, Math.min(height - 1, Math.round(y))) * width;
  const found: Run[] = [];
  for (let x = 0; x < width; x += 1) {
    if (data[(row + x) * 4 + 3] < 128) continue;
    const left = x;
    while (x + 1 < width && data[(row + x + 1) * 4 + 3] >= 128) x += 1;
    found.push({ left, right: x });
  }
  return found;
}

/**
 * Part of the body that crosses the axis, ignoring arms held away from it. Between open
 * legs the axis meets no body, and the two legs on its sides count as one.
 */
function crossing(image: Raster, y: number, axis: number): Run | null {
  const reach = image.width * 0.08;
  const near = runs(image, y).filter(({ left, right }) => left <= axis + reach && right >= axis - reach);
  const hit = near.find(({ left, right }) => left <= axis && right >= axis);
  if (hit || near.length === 0) return hit ?? null;
  return { left: near[0].left, right: near[near.length - 1].right };
}

/**
 * Finds head, shoulders, waist and hips on a standing, front-facing silhouette. The neck is
 * looked for in the picture; without a visible one, as under long hair, average proportions
 * apply. Widths are measured, and clamped where arms merge with the torso.
 */
export function detectAnchors(image: Raster): BodyAnchors {
  const bounds = subjectBounds(image);
  if (!bounds || bounds.height < bounds.width * 1.2) return DEFAULT_ANCHORS;

  // The torso is the widest part of the middle rows, also with a hand on the hip or in the air.
  const middles: number[] = [];
  for (let share = 0.28; share <= 0.46; share += 0.02) {
    const widest = runs(image, bounds.y + bounds.height * share).sort((p, q) => q.right - q.left - p.right + p.left)[0];
    if (widest) middles.push((widest.left + widest.right) / 2);
  }
  const torso = median(middles);
  const bottom = bounds.y + bounds.height;
  let headTop = bounds.y;
  while (headTop < bottom && !crossing(image, headTop, torso)) headTop += 1;
  const tall = bottom - headTop;
  const at = (share: number) => headTop + tall * share;
  const head = crossing(image, at(0.07), torso);
  const axis = head ? (head.left + head.right) / 2 : torso;
  const widthAt = (share: number) => {
    const run = crossing(image, at(share), axis);
    return run ? (run.right - run.left + 1) / tall : 0;
  };

  let narrow = 0;
  let shoulder = 0.18;
  const headWidth = Math.max(widthAt(0.05), widthAt(0.07), widthAt(0.09));
  let narrowest = headWidth * 0.8;
  for (let share = 0.11; share <= 0.21; share += 0.005) {
    const width = widthAt(share);
    if (width >= narrowest) continue;
    narrowest = width;
    narrow = share;
  }
  if (narrow) {
    const full = Math.max(widthAt(narrow + 0.06), widthAt(narrow + 0.08));
    shoulder = narrow + 0.01;
    while (shoulder < narrow + 0.08 && widthAt(shoulder) < full * 0.85) shoulder += 0.005;
  }
  // The rest of the body follows from the shoulders down.
  const below = (share: number) => shoulder + (1 - shoulder) * share;
  const waist = below(0.256);
  const hip = below(0.39);
  const y = (share: number) => at(share) / image.height;
  const measure = (share: number, min: number, max: number) => {
    const width = median([-0.015, 0, 0.015].map((offset) => widthAt(share + offset)));
    return (Math.max(min, Math.min(max, width)) * tall) / image.width;
  };

  return {
    centerX: axis / image.width,
    headTopY: y(0),
    neckY: y(shoulder - 0.035),
    shoulderY: y(shoulder),
    shoulderWidth: measure(shoulder + 0.02, 0.2, 0.29),
    waistY: y(waist),
    waistWidth: measure(waist, 0.13, 0.24),
    hipY: y(hip),
    hipWidth: measure(hip, 0.16, 0.27),
    ankleY: y(0.95),
    footY: y(1),
  };
}

export interface Placement {
  /** Fractions of the model image. */
  left: number;
  top: number;
  width: number;
  height: number;
  z: number;
}

interface FitRule {
  z: number;
  top: (a: BodyAnchors) => number;
  bottom: (a: BodyAnchors) => number;
  /** Narrowest acceptable width as a multiple of a body width. */
  minWidth: (a: BodyAnchors) => number;
  offsetX?: number;
}

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

function upper(z: number, length: number, ease: number): FitRule {
  return {
    z,
    top: (a) => lerp(a.neckY, a.shoulderY, 0.1),
    bottom: (a) => lerp(a.hipY, a.ankleY, length),
    minWidth: (a) => a.shoulderWidth * ease,
  };
}

function lower(z: number, end: number, ease = 1.08): FitRule {
  return {
    z,
    top: (a) => lerp(a.waistY, a.hipY, 0.1),
    bottom: (a) => lerp(a.hipY, a.ankleY, end),
    minWidth: (a) => a.hipWidth * ease,
  };
}

const feet = (rise: number): FitRule => ({
  z: 10,
  top: (a) => lerp(a.footY, a.hipY, rise),
  bottom: (a) => a.footY + 0.012,
  minWidth: () => 0,
});

const FIT_RULES: Record<GarmentType, FitRule> = {
  tshirt: upper(30, 0.06, 1.15), shirt: upper(30, 0.1, 1.15), polo: upper(30, 0.06, 1.15),
  blouse: upper(30, 0.06, 1.15), top: upper(30, 0.0, 0.8), sweater: upper(40, 0.07, 1.2),
  hoodie: upper(40, 0.08, 1.25), cardigan: upper(42, 0.12, 1.2), blazer: upper(44, 0.14, 1.2),
  jacket: upper(50, 0.1, 1.28), coat: upper(52, 0.52, 1.28), dress: upper(28, 0.5, 1.05),
  sportswear: upper(30, 0.06, 1.15), pajamas: upper(30, 0.1, 1.15), swimwear: lower(20, 0.12), underwear: lower(18, 0.08),
  trousers: lower(22, 1.0), jeans: lower(22, 1.0), shorts: lower(22, 0.36, 1.15), skirt: lower(24, 0.45, 1.1),
  sneakers: feet(0.13), shoes: feet(0.12), boots: feet(0.3), sandals: feet(0.1), socks: feet(0.2),
  bag: { z: 60, top: (a) => a.hipY - 0.02, bottom: (a) => a.hipY + 0.17, minWidth: () => 0, offsetX: 0.72 },
  belt: { z: 32, top: (a) => a.waistY + 0.03, bottom: (a) => a.waistY + 0.055, minWidth: (a) => a.waistWidth * 1.08 },
  scarf: { z: 56, top: (a) => a.neckY - 0.015, bottom: (a) => lerp(a.neckY, a.waistY, 0.75), minWidth: () => 0 },
  hat: { z: 58, top: (a) => a.headTopY - 0.035, bottom: (a) => lerp(a.headTopY, a.neckY, 0.42), minWidth: () => 0 },
  tie: { z: 46, top: (a) => a.neckY + 0.012, bottom: (a) => a.waistY + 0.03, minWidth: () => 0 },
};

export const NO_ADJUSTMENT: FitAdjustment = { dx: 0, dy: 0, scale: 1 };

/** Places a garment image over the model, keeping its proportions. */
export function placeGarment(
  type: GarmentType, garmentAspect: number, anchors: BodyAnchors, modelAspect: number,
  adjustment: FitAdjustment | null,
): Placement {
  const rule = FIT_RULES[type];
  const { dx, dy, scale } = adjustment ?? NO_ADJUSTMENT;
  const top = rule.top(anchors);
  let height = rule.bottom(anchors) - top;
  // Both fractions refer to different sides, hence the model aspect ratio.
  let width = (height * garmentAspect) / modelAspect;
  const minimum = rule.minWidth(anchors);
  if (width < minimum) {
    width = minimum;
    height = (width * modelAspect) / garmentAspect;
  }
  width *= scale;
  height *= scale;
  const center = anchors.centerX + (rule.offsetX ?? 0) * anchors.shoulderWidth + dx;
  return { left: center - width / 2, top: top + dy, width, height, z: rule.z };
}
