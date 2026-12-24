import { fitSurface, median, reduce } from './background';
import { subjectBounds, type Raster } from './raster';

const percentile = (values: ArrayLike<number>, share: number): number =>
  Float32Array.from(values).sort()[Math.floor((values.length - 1) * share)] ?? 0;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Brightest channel of every cell of a reduced photo. */
const brightness = (rgb: Float32Array) =>
  Float32Array.from({ length: rgb.length / 3 }, (_, p) => Math.max(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]));

/**
 * Lifts an underexposed photo and, with `flatten`, evens out light that falls from one side.
 * Both are read from the photo around the garment, never from the garment itself: a dark red
 * shirt in good light keeps its red. Works in place on `subject`, which must match `photo`.
 */
export function evenLight(photo: Raster, subject: Raster, flatten: boolean): Raster {
  const { width, height, data } = subject;
  const grid = reduce(photo, 64);
  const total = grid.width * grid.height;
  const bright = brightness(grid.rgb);
  const covered: number[] = [];
  const around: number[] = [];
  for (let p = 0; p < total; p += 1) {
    const x = Math.min(width - 1, ((p % grid.width) + 0.5) * grid.cell) | 0;
    const y = Math.min(height - 1, (Math.floor(p / grid.width) + 0.5) * grid.cell) | 0;
    (data[(y * width + x) * 4 + 3] > 0 ? covered : around).push(p);
  }
  if (covered.length === 0) return subject;
  const gain = Math.min(
    clamp(215 / percentile(bright, 0.97), 1, 1.2),
    Math.max(1, 248 / percentile(covered.map((p) => bright[p]), 0.98)),
  );

  const factor = new Float32Array(total).fill(gain);
  if (flatten && around.length > total * 0.15) {
    let cells = around;
    let light = fitSurface(grid, grid.rgb, cells);
    const level = (values: Float32Array, p: number) => values[p * 3] + values[p * 3 + 1] + values[p * 3 + 2];
    const error = (p: number) => Math.abs(level(grid.rgb, p) / level(light, p) - 1);
    // Second look without the shadow of the garment and other things in the frame.
    const usual = median(cells.map(error));
    cells = cells.filter((p) => error(p) < usual * 2.5);
    light = fitSurface(grid, grid.rgb, cells);
    // Floor and bed in one frame are two materials, not one light.
    if (median(around.map(error)) < 0.06) {
      const middle = median(covered.map((p) => level(light, p)));
      for (const p of covered) factor[p] *= clamp(middle / level(light, p), 0.85, 1.18);
    }
  }

  for (let y = 0; y < height; y += 1) {
    const row = Math.floor(y / grid.cell) * grid.width;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;
      const k = factor[row + Math.floor(x / grid.cell)];
      data[i] = Math.min(255, data[i] * k);
      data[i + 1] = Math.min(255, data[i + 1] * k);
      data[i + 2] = Math.min(255, data[i + 2] * k);
    }
  }
  return subject;
}

/** What the user can do better in the next shot. */
export type PhotoIssue = 'dark' | 'blurry' | 'cropped' | 'low-contrast' | 'busy-background';

export interface PhotoQuality {
  ok: boolean;
  issues: PhotoIssue[];
}

const REACH = 8;

/**
 * How sudden the strongest edges are along one direction: the share of an 8-pixel change that
 * happens within 2 pixels. It is close to 1 on a crisp edge and to 0.25 on a blurred one.
 */
function crispness(data: Raster['data'], lines: number, length: number, stride: number, jump: number): number {
  const line = new Float32Array(length);
  const edges: { change: number; steepest: number }[] = [];
  // Averaging a few parallel lines hides the grain of dim photos, which would look like detail.
  for (let first = 0; first + 5 <= lines; first += Math.max(5, Math.floor(lines / 100))) {
    line.fill(0);
    for (let k = first; k < first + 5; k += 1) {
      for (let i = 0; i < length; i += 1) line[i] += data[(k * jump + i * stride) * 4 + 1] / 5;
    }
    for (let i = 0; i + REACH < length; i += 1) {
      const change = Math.abs(line[i + REACH] - line[i]);
      if (change < 22) continue;
      let steepest = 0;
      for (let j = i; j <= i + REACH - 2; j += 1) steepest = Math.max(steepest, Math.abs(line[j + 2] - line[j]));
      edges.push({ change, steepest });
    }
  }
  const top = edges.reduce((max, { change }) => Math.max(max, change), 0);
  const strong = edges.filter(({ change }) => change > top * 0.6);
  // Too few edges say nothing about focus.
  return strong.length < 100 ? 1 : median(strong.map(({ change, steepest }) => steepest / change));
}

/** Camera shake blurs one direction only, so the worse of the two decides. */
const isBlurry = ({ width, height, data }: Raster) =>
  Math.min(crispness(data, height, width, 1, width), crispness(data, width, height, width, 1)) < 0.42;

/** True when the subject runs out of the frame. */
function isCropped(cutout: Raster): boolean {
  const { width, height, data } = cutout;
  const bounds = subjectBounds(cutout);
  if (!bounds) return false;
  const touches = (length: number, index: (i: number) => number) => {
    let solid = 0;
    for (let i = 0; i < length; i += 1) if (data[index(i) * 4 + 3] >= 128) solid += 1;
    return solid > length * 0.04;
  };
  return touches(width, (x) => x) || touches(width, (x) => (height - 1) * width + x) ||
    touches(height, (y) => y * width) || touches(height, (y) => y * width + width - 1);
}

/** Checks a photo, and when available the cutout made from it, for problems only a new shot can solve. */
export function assessPhoto(photo: Raster, cutout?: Raster): PhotoQuality {
  const issues: PhotoIssue[] = [];
  if (percentile(brightness(reduce(photo, 64).rgb), 0.95) < 75) issues.push('dark');
  if (isBlurry(photo)) issues.push('blurry');
  if (cutout && isCropped(cutout)) issues.push('cropped');
  return { ok: issues.length === 0, issues };
}
