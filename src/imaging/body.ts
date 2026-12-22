import type { BodyAnchors, FitAdjustment, GarmentType } from '@/domain/types';

import { subjectBounds, type Raster } from './raster';

/** Used when the silhouette cannot be read, and for the built-in mannequin. */
export const DEFAULT_ANCHORS: BodyAnchors = {
  centerX: 0.5, headTopY: 0.04, neckY: 0.165, shoulderY: 0.2, shoulderWidth: 0.33, waistY: 0.4, waistWidth: 0.23,
  hipY: 0.5, hipWidth: 0.29, ankleY: 0.92, footY: 0.96,
};

/** Width of the run of solid pixels that crosses the body axis, ignoring arms held away from it. */
function torsoRun(image: Raster, y: number, axis: number): { left: number; right: number } | null {
  const row = Math.max(0, Math.min(image.height - 1, Math.round(y))) * image.width;
  const solid = (x: number) => x >= 0 && x < image.width && image.data[(row + x) * 4 + 3] >= 128;
  let start = Math.round(axis);
  for (let offset = 0; !solid(start) && offset < image.width * 0.08; offset += 1) {
    if (solid(Math.round(axis) + offset)) start = Math.round(axis) + offset;
    else if (solid(Math.round(axis) - offset)) start = Math.round(axis) - offset;
  }
  if (!solid(start)) return null;
  let left = start;
  let right = start;
  while (solid(left - 1)) left -= 1;
  while (solid(right + 1)) right += 1;
  return { left, right };
}

/**
 * Finds shoulders, waist and hips on a standing, front-facing silhouette.
 * Heights follow average proportions; widths are read from the picture and only
 * clamped when arms merge with the torso.
 */
export function detectAnchors(image: Raster): BodyAnchors {
  const bounds = subjectBounds(image);
  if (!bounds || bounds.height < bounds.width * 1.4) return DEFAULT_ANCHORS;
  const at = (share: number) => bounds.y + bounds.height * share;

  // The head is the steadiest reference for the body axis.
  const head = torsoRun(image, at(0.07), bounds.x + bounds.width / 2);
  const axis = head ? (head.left + head.right) / 2 : bounds.x + bounds.width / 2;
  const measure = (share: number, min: number, max: number) => {
    const run = torsoRun(image, at(share), axis);
    const width = run ? run.right - run.left + 1 : 0;
    return Math.max(bounds.height * min, Math.min(bounds.height * max, width)) / image.width;
  };
  const y = (share: number) => at(share) / image.height;

  return {
    centerX: axis / image.width,
    headTopY: y(0),
    neckY: y(0.145),
    shoulderY: y(0.18),
    shoulderWidth: measure(0.2, 0.2, 0.29),
    waistY: y(0.39),
    waistWidth: measure(0.39, 0.13, 0.24),
    hipY: y(0.5),
    hipWidth: measure(0.5, 0.16, 0.27),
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
