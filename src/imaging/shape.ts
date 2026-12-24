import type { GarmentType } from '@/domain/types';

import { subjectBounds, type Raster } from './raster';

const ROWS = 60;
/** The gap between two legs or two shoes is looked for this far from the axis, as a share of the width. */
const REACH = 0.14;

/**
 * Tells from the outline what no top looks like: two legs, or two separate shoes.
 * Returns null when the outline says nothing, which is the case for every top, skirt and dress.
 * Expects an upright cutout.
 */
export function guessType(image: Raster): GarmentType | null {
  const bounds = subjectBounds(image);
  if (!bounds) return null;
  const { x: left, y: top, width, height } = bounds;
  const solid = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3] >= 128;

  /** Whether the row is garment, then nothing near the axis, then garment again. */
  const parted = (y: number) => {
    const from = Math.round(left + width * (0.5 - REACH));
    const to = Math.round(left + width * (0.5 + REACH));
    let empty = -1;
    for (let x = from; x <= to && empty < 0; x += 1) if (!solid(x, y)) empty = x;
    if (empty < 0) return false;
    let before = false;
    let after = false;
    for (let x = left; x < empty && !before; x += 1) before = solid(x, y);
    for (let x = empty; x < left + width && !after; x += 1) after = solid(x, y);
    return before && after;
  };

  const gap = Array.from({ length: ROWS }, (_, i) => parted(Math.floor(top + ((i + 0.5) / ROWS) * height)));
  const share = gap.filter(Boolean).length / ROWS;
  if (share > 0.9) return width > height * 0.6 ? 'sneakers' : null;

  // Legs part below the waist and stay apart, even when the hems touch at the very end.
  const start = gap.indexOf(true) / ROWS;
  const end = (gap.lastIndexOf(true) + 1) / ROWS;
  if (share < 0.2 || start < 0.25 || end < 0.85 || share < (end - start) * 0.9) return null;
  return height > width * 1.25 ? 'trousers' : 'shorts';
}
