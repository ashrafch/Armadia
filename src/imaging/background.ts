import { rgbToLab } from '@/domain/color';

import type { Raster } from './raster';

/**
 * Fallback for devices without a native segmentation model. The silhouette is decided on a
 * reduced copy, which averages noise away and costs a fraction of the time; only the outline
 * is then worked out on the full picture.
 */
const GRID_SIDE = 320;

/** Reduced copy of a photo: mean colour of every cell, both in RGB and in Lab. */
export interface Grid {
  width: number;
  height: number;
  cell: number;
  rgb: Float32Array;
  lab: Float32Array;
}

export function reduce({ width: fullWidth, height: fullHeight, data }: Raster, longSide = GRID_SIDE): Grid {
  const cell = Math.max(1, Math.round(Math.max(fullWidth, fullHeight) / longSide));
  const width = Math.ceil(fullWidth / cell);
  const height = Math.ceil(fullHeight / cell);
  const rgb = new Float32Array(width * height * 3);
  const lab = new Float32Array(width * height * 3);
  // A few pixels per cell are enough to average the noise.
  const step = Math.max(1, Math.floor(cell / 2));
  for (let gy = 0, o = 0; gy < height; gy += 1) {
    for (let gx = 0; gx < width; gx += 1, o += 3) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = gy * cell; y < Math.min(fullHeight, (gy + 1) * cell); y += step) {
        for (let x = gx * cell; x < Math.min(fullWidth, (gx + 1) * cell); x += step) {
          const i = (y * fullWidth + x) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n += 1;
        }
      }
      rgb[o] = r / n;
      rgb[o + 1] = g / n;
      rgb[o + 2] = b / n;
      const color = rgbToLab(Math.round(rgb[o]), Math.round(rgb[o + 1]), Math.round(rgb[o + 2]));
      lab[o] = color.l;
      lab[o + 1] = color.a;
      lab[o + 2] = color.b;
    }
  }
  return { width, height, cell, rgb, lab };
}

export function median(values: number[]): number {
  return [...values].sort((p, q) => p - q)[Math.floor(values.length / 2)] ?? 0;
}

const TERMS = 6;

/**
 * Least-squares surface, quadratic in x and y, through three interleaved channels.
 * Light falls off smoothly over a wall or a bed, and this follows it.
 */
export function fitSurface({ width, height }: Grid, values: Float32Array, cells: number[]): Float32Array {
  const at = (p: number) => {
    const x = (p % width) / width - 0.5;
    const y = Math.floor(p / width) / height - 0.5;
    return [1, x, y, x * x, x * y, y * y];
  };
  const rows = Array.from({ length: TERMS }, () => new Float64Array(TERMS + 3));
  for (const p of cells) {
    const terms = at(p);
    for (let i = 0; i < TERMS; i += 1) {
      for (let j = 0; j < TERMS; j += 1) rows[i][j] += terms[i] * terms[j];
      for (let c = 0; c < 3; c += 1) rows[i][TERMS + c] += terms[i] * values[p * 3 + c];
    }
  }
  // A touch of damping keeps the surface flat where no cell says otherwise.
  for (let i = 1; i < TERMS; i += 1) rows[i][i] += cells.length * 1e-4;
  for (let i = 0; i < TERMS; i += 1) {
    const pivot = rows[i][i] || 1;
    for (let j = i; j < TERMS + 3; j += 1) rows[i][j] /= pivot;
    for (let k = 0; k < TERMS; k += 1) {
      if (k === i) continue;
      const factor = rows[k][i];
      for (let j = i; j < TERMS + 3; j += 1) rows[k][j] -= factor * rows[i][j];
    }
  }
  const surface = new Float32Array(width * height * 3);
  for (let p = 0; p < width * height; p += 1) {
    const x = (p % width) / width - 0.5;
    const y = Math.floor(p / width) / height - 0.5;
    for (let c = 0; c < 3; c += 1) {
      const k = TERMS + c;
      surface[p * 3 + c] = rows[0][k] + x * (rows[1][k] + x * rows[3][k] + y * rows[4][k]) + y * (rows[2][k] + y * rows[5][k]);
    }
  }
  return surface;
}

/** Colour expected behind the garment, with how much it varies around that. */
interface Backdrop {
  surface: Float32Array;
  lightSpread: number;
  tintSpread: number;
}

/**
 * How far a cell is from the backdrop, in units of the backdrop's own variation.
 * A shadow scales L + 16, a and b together, so the tint is compared at equal lightness.
 */
function offsets(grid: Grid, surface: Float32Array, p: number): { light: number; tint: number } {
  const { lab } = grid;
  const scale = (lab[p * 3] + 16) / (surface[p * 3] + 16);
  return {
    light: lab[p * 3] - surface[p * 3],
    tint: Math.hypot(lab[p * 3 + 1] - surface[p * 3 + 1] * scale, lab[p * 3 + 2] - surface[p * 3 + 2] * scale),
  };
}

function describe(grid: Grid, surface: Float32Array, cells: number[]): Backdrop {
  const all = cells.map((p) => offsets(grid, surface, p));
  return {
    surface,
    lightSpread: Math.max(1.2, 1.5 * median(all.map(({ light }) => Math.abs(light)))),
    tintSpread: Math.max(0.9, 0.9 * median(all.map(({ tint }) => tint))),
  };
}

function distanceAt(grid: Grid, { surface, lightSpread, tintSpread }: Backdrop, p: number): number {
  const { light, tint } = offsets(grid, surface, p);
  return Math.hypot(light / lightSpread, tint / tintSpread);
}

function distances(grid: Grid, backdrop: Backdrop): Float32Array {
  const result = new Float32Array(grid.width * grid.height);
  for (let p = 0; p < result.length; p += 1) result[p] = distanceAt(grid, backdrop, p);
  return result;
}

function borderCells({ width, height }: Grid): number[] {
  const cells: number[] = [];
  for (let p = 0; p < width * height; p += 1) {
    const x = p % width;
    const y = Math.floor(p / width);
    if (Math.min(x, y, width - 1 - x, height - 1 - y) < 3) cells.push(p);
  }
  return cells;
}

/** Learns the backdrop from the frame border, leaving out whatever sticks out of the photo. */
function learnBackdrop(grid: Grid, border: number[]): { backdrop: Backdrop; share: number } {
  const middle = [0, 1, 2].map((c) => median(border.map((p) => grid.lab[p * 3 + c])));
  let backdrop = describe(grid, new Float32Array(grid.lab.length).map((_, i) => middle[i % 3]), border);
  let inliers = border;
  for (let round = 0; round < 3; round += 1) {
    const current = backdrop;
    inliers = border.filter((p) => distanceAt(grid, current, p) < 3.5);
    backdrop = describe(grid, fitSurface(grid, grid.lab, inliers), inliers);
  }
  return { backdrop, share: inliers.length / border.length };
}

/** Marks the backdrop with 1, starting from the frame border and then from the holes of the garment. */
function spread(
  grid: Grid, backdrop: Backdrop, distance: Float32Array, limit: number, border: number[], shadows = true,
): Uint8Array {
  const { width, height, lab } = grid;
  const total = width * height;
  const clear = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const smooth = 2 + backdrop.lightSpread * 0.4;
  const visit = (p: number, from: number) => {
    if (clear[p]) return;
    if (distance[p] > limit) {
      // Beyond the plain backdrop only its shadow is followed, as long as it fades gently.
      if (!shadows || from < 0 || Math.abs(lab[p * 3] - lab[from * 3]) > smooth) return;
      const { light, tint } = offsets(grid, backdrop.surface, p);
      if (light > 0 || light < -45 || tint > backdrop.tintSpread * 2.5) return;
    }
    clear[p] = 1;
    queue[tail] = p;
    tail += 1;
  };
  const grow = () => {
    while (head < tail) {
      const p = queue[head];
      head += 1;
      const x = p % width;
      if (x > 0) visit(p - 1, p);
      if (x < width - 1) visit(p + 1, p);
      if (p >= width) visit(p - width, p);
      if (p < total - width) visit(p + width, p);
    }
  };
  for (const p of border) visit(p, -1);
  grow();

  // Enclosed areas are holes only when they match the backdrop closely: a print rarely does.
  const seen = clear.slice();
  const area = new Int32Array(total);
  for (let start = 0; start < total; start += 1) {
    if (seen[start] || distance[start] > limit) continue;
    let size = 1;
    area[0] = start;
    seen[start] = 1;
    let light = 0;
    let tint = 0;
    for (let i = 0; i < size; i += 1) {
      const p = area[i];
      const offset = offsets(grid, backdrop.surface, p);
      light += offset.light;
      tint += offset.tint;
      const x = p % width;
      for (let side = 0; side < 4; side += 1) {
        const n = side === 0 ? p - width : side === 1 ? p + width : side === 2 ? p - 1 : p + 1;
        if (n < 0 || n >= total || (side === 2 && x === 0) || (side === 3 && x === width - 1)) continue;
        if (seen[n] || distance[n] > limit) continue;
        seen[n] = 1;
        area[size] = n;
        size += 1;
      }
    }
    const close = light / size < 2 && light / size > -9 && tint / size < backdrop.tintSpread * 1.8;
    if (size < total * 0.0008 || !close) continue;
    for (let i = 0; i < size; i += 1) visit(area[i], -1);
  }
  grow();
  return clear;
}

/** Sum of a mask over a square window of the given radius, clamped to the grid. */
function windowSum(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const slide = (from: Uint8Array, lines: number, length: number, stride: number, jump: number) => {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < lines; line += 1) {
      const first = line * jump;
      const last = first + (length - 1) * stride;
      let sum = from[first] * (radius + 1);
      for (let d = 1; d <= radius; d += 1) sum += from[Math.min(last, first + d * stride)];
      for (let i = 0, p = first; i < length; i += 1, p += stride) {
        to[p] = sum;
        sum += from[i + radius + 1 < length ? p + (radius + 1) * stride : last] - from[i > radius ? p - radius * stride : first];
      }
    }
    return to;
  };
  return slide(slide(mask, height, width, 1, width), width, height, width, 1);
}

/** Turns the backdrop mask into a tidy garment mask. */
function tidy(grid: Grid, backdrop: Backdrop, clear: Uint8Array): Uint8Array {
  const { width, height } = grid;
  const garment = clear.map((value) => 1 - value);
  // Floor joints and contact shadows are thin and only a darker backdrop: they are peeled off
  // from outside. A grey garment looks the same but is thick; straps have a colour of their own.
  const tints: number[] = [];
  for (let p = 0; p < garment.length; p += 5) if (garment[p]) tints.push(offsets(grid, backdrop.surface, p).tint);
  const tintLimit = Math.min(Math.max(6, backdrop.tintSpread * 3), median(tints) * 0.5);
  const dark = garment.map((value, p) => {
    if (!value) return 0;
    const { light, tint } = offsets(grid, backdrop.surface, p);
    return Number(light < 0 && light > -50 && tint < tintLimit);
  });
  const core = windowSum(dark, width, height, 2).map((sum) => Number(sum === 25));
  const thick = windowSum(core, width, height, 2);
  for (let round = 0; round < 4; round += 1) {
    const before = garment.slice();
    for (let p = width; p < before.length - width; p += 1) {
      if (!dark[p] || thick[p]) continue;
      if (!before[p - 1] || !before[p + 1] || !before[p - width] || !before[p + width]) garment[p] = 0;
    }
  }
  return windowSum(garment, width, height, 1).map((sum) => Number(sum >= 5));
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/** Writes the alpha of the full picture; only cells crossed by the outline need a closer look. */
function paintAlpha(image: Raster, grid: Grid, garment: Uint8Array): void {
  const { width, height, data } = image;
  const { cell, rgb } = grid;
  const near = windowSum(garment, grid.width, grid.height, 1);
  const front = [0, 0, 0];
  const back = [0, 0, 0];
  for (let gy = 0; gy < grid.height; gy += 1) {
    for (let gx = 0; gx < grid.width; gx += 1) {
      const p = gy * grid.width + gx;
      const right = Math.min(width, (gx + 1) * cell);
      const bottom = Math.min(height, (gy + 1) * cell);
      if (near[p] === 9) continue;
      if (near[p] === 0) {
        for (let y = gy * cell; y < bottom; y += 1) {
          for (let x = gx * cell; x < right; x += 1) data[(y * width + x) * 4 + 3] = 0;
        }
        continue;
      }

      // Pure colours on the two sides, a little away from the outline; the closest count most.
      front.fill(0);
      back.fill(0);
      let frontWeight = 0;
      let backWeight = 0;
      for (let y = Math.max(0, gy - 3); y <= Math.min(grid.height - 1, gy + 3); y += 1) {
        for (let x = Math.max(0, gx - 3); x <= Math.min(grid.width - 1, gx + 3); x += 1) {
          const q = y * grid.width + x;
          const side = near[q] === 9 ? front : near[q] === 0 ? back : null;
          if (!side) continue;
          const weight = 1 / ((x - gx) ** 2 + (y - gy) ** 2) ** 2;
          for (let c = 0; c < 3; c += 1) side[c] += rgb[q * 3 + c] * weight;
          if (side === front) frontWeight += weight;
          else backWeight += weight;
        }
      }
      let contrast = 0;
      if (frontWeight && backWeight) {
        for (let c = 0; c < 3; c += 1) {
          front[c] /= frontWeight;
          back[c] /= backWeight;
          contrast += (front[c] - back[c]) ** 2;
        }
      }
      for (let y = gy * cell; y < bottom; y += 1) {
        for (let x = gx * cell; x < right; x += 1) {
          // Share of garment around the pixel, interpolated between cells.
          const fx = (x + 0.5) / cell - 0.5;
          const fy = (y + 0.5) / cell - 0.5;
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          const left = y0 * grid.width + x0;
          const stepX = x0 < 0 ? 1 : 0;
          const stepY = y0 < 0 ? grid.width : 0;
          const a = left + stepX + stepY;
          const nextX = x0 < 0 || x0 >= grid.width - 1 ? 0 : 1;
          const nextY = y0 < 0 || y0 >= grid.height - 1 ? 0 : grid.width;
          const tx = fx - x0;
          const ty = fy - y0;
          const share = ((near[a] * (1 - tx) + near[a + nextX] * tx) * (1 - ty) +
            (near[a + nextY] * (1 - tx) + near[a + nextX + nextY] * tx) * ty) / 9;
          const i = (y * width + x) * 4;
          let alpha = clamp01((share - 0.5) * cell + 0.5);
          if (contrast > 1600) {
            let along = 0;
            for (let c = 0; c < 3; c += 1) along += (data[i + c] - back[c]) * (front[c] - back[c]);
            const mixed = clamp01((along / contrast - 0.12) / 0.76);
            alpha = Math.max(clamp01(share * 8 - 7), Math.min(clamp01(share * 8), mixed));
          }
          data[i + 3] = alpha * 255;
        }
      }
    }
  }
}

export interface FloodResult {
  image: Raster;
  /** False when the garment could not be told from the background. */
  reliable: boolean;
  /** Why the result is unreliable or, when it is reliable, why it deserves a second look. */
  issue: 'low-contrast' | 'busy-background' | null;
}

/** Removes a fairly uniform background, following soft shadows, uneven light and wood grain. */
export function removePlainBackground(photo: Raster): FloodResult {
  const image = { ...photo, data: new Uint8ClampedArray(photo.data) };
  const grid = reduce(photo);
  const total = grid.width * grid.height;
  const border = borderCells(grid);
  const { backdrop: first, share } = learnBackdrop(grid, border);
  if (share < 0.5 || first.lightSpread > 11 || first.tintSpread > 8) {
    return { image, reliable: false, issue: 'busy-background' };
  }

  let backdrop = first;
  let distance = distances(grid, backdrop);
  let clear = spread(grid, backdrop, distance, 3.5, border);
  // The border only guesses the light in the middle: learn it again from all the backdrop found.
  const found: number[] = [];
  for (let p = 0; p < total; p += 5) if (clear[p] && distance[p] < 3.5) found.push(p);
  backdrop = describe(grid, fitSurface(grid, grid.lab, found), found);
  distance = distances(grid, backdrop);
  // A garment that stands out allows a wider tolerance, which absorbs grain and creases.
  const outside: number[] = [];
  for (let p = 0; p < total; p += 5) if (!clear[p]) outside.push(distance[p]);
  const limit = Math.max(3.5, Math.min(9, median(outside) * 0.35));
  clear = spread(grid, backdrop, distance, limit, border);
  // A grey garment on a white wall can pass for a shadow: when half of it goes, shadows stay.
  const strict = spread(grid, backdrop, distance, limit, border, false);
  const count = (mask: Uint8Array) => mask.reduce((sum, value) => sum + value, 0);
  if (total - count(clear) < (total - count(strict)) * 0.5) clear = strict;

  const garment = tidy(grid, backdrop, clear);
  const kept = count(garment) / total;
  if (kept < 0.03) return { image, reliable: false, issue: 'low-contrast' };
  if (kept > 0.92) return { image, reliable: false, issue: 'busy-background' };
  paintAlpha(image, grid, garment);
  const contrast: number[] = [];
  for (let p = 0; p < total; p += 5) if (garment[p]) contrast.push(distance[p]);
  return { image, reliable: true, issue: median(contrast) < 5.6 ? 'low-contrast' : null };
}
