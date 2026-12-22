import { chroma, rgbToHex, rgbToLab, type Lab } from '@/domain/color';

/** Uncompressed RGBA image, 8 bits per channel, not premultiplied. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const SOLID = 128;

/** True when the photo already carries a cutout. */
export function hasTransparency(image: Raster): boolean {
  let clear = 0;
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < SOLID) clear += 1;
  return clear > image.width * image.height * 0.02;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function borderSamples(image: Raster): Lab[] {
  const { width, height, data } = image;
  const step = Math.max(1, Math.floor((width + height) / 400));
  const samples: Lab[] = [];
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    samples.push(rgbToLab(data[i], data[i + 1], data[i + 2]));
  };
  for (let x = 0; x < width; x += step) {
    push(x, 1);
    push(x, height - 2);
  }
  for (let y = 0; y < height; y += step) {
    push(1, y);
    push(width - 2, y);
  }
  return samples;
}

export interface FloodResult {
  image: Raster;
  /** False when the background is too busy to be trusted. */
  reliable: boolean;
}

/**
 * Removes a plain background by growing a region from the edges of the photo.
 * It is the fallback for devices without a native segmentation model.
 */
export function removePlainBackground(image: Raster, tolerance = 17): FloodResult {
  const { width, height } = image;
  const data = new Uint8ClampedArray(image.data);
  const samples = borderSamples(image);
  const background: Lab = {
    l: median(samples.map((s) => s.l)), a: median(samples.map((s) => s.a)), b: median(samples.map((s) => s.b)),
  };
  // Shadows change lightness far more than hue, so lightness weighs less.
  const distance = (p: Lab, q: Lab) => Math.hypot((p.l - q.l) * 0.6, p.a - q.a, p.b - q.b);
  const spread = median(samples.map((sample) => distance(sample, background)));
  const limit = tolerance + Math.min(10, spread * 1.5);

  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  const lab = (p: number) => rgbToLab(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
  const visit = (p: number, from: Lab | null) => {
    if (visited[p]) return;
    const color = lab(p);
    if (distance(color, background) > limit) return;
    if (from && distance(color, from) > 7) return;
    visited[p] = 1;
    queue[tail] = p;
    tail += 1;
  };

  for (let x = 0; x < width; x += 1) {
    visit(x, null);
    visit((height - 1) * width + x, null);
  }
  for (let y = 0; y < height; y += 1) {
    visit(y * width, null);
    visit(y * width + width - 1, null);
  }
  while (head < tail) {
    const p = queue[head];
    head += 1;
    const color = lab(p);
    const x = p % width;
    if (x > 0) visit(p - 1, color);
    if (x < width - 1) visit(p + 1, color);
    if (p >= width) visit(p - width, color);
    if (p < total - width) visit(p + width, color);
  }
  for (let p = 0; p < total; p += 1) if (visited[p]) data[p * 4 + 3] = 0;

  const remaining = 1 - tail / total;
  return { image: { width, height, data }, reliable: spread < 9 && remaining > 0.03 && remaining < 0.92 };
}

/** Drops stray specks while keeping separate parts of comparable size, such as a pair of shoes. */
export function keepMainSubjects(image: Raster, minShare = 0.12): Raster {
  const { width, height } = image;
  const total = width * height;
  const data = new Uint8ClampedArray(image.data);
  const labels = new Int32Array(total);
  const sizes = [0];
  const queue = new Int32Array(total);

  for (let start = 0; start < total; start += 1) {
    if (labels[start] || data[start * 4 + 3] < SOLID) continue;
    const label = sizes.length;
    let head = 0;
    let tail = 1;
    queue[0] = start;
    labels[start] = label;
    while (head < tail) {
      const p = queue[head];
      head += 1;
      const x = p % width;
      const near = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      for (const n of near) {
        if (n < 0 || n >= total || labels[n] || data[n * 4 + 3] < SOLID) continue;
        labels[n] = label;
        queue[tail] = n;
        tail += 1;
      }
    }
    sizes.push(tail);
  }

  const largest = sizes.reduce((max, size) => Math.max(max, size), 0);
  for (let p = 0; p < total; p += 1) {
    if (sizes[labels[p]] < largest * minShare || labels[p] === 0) data[p * 4 + 3] = 0;
  }
  return { width, height, data };
}

/** Trims the one-pixel halo left by the old background and softens the edge. */
export function refineEdges(image: Raster): Raster {
  const { width, height } = image;
  const source = image.data;
  const data = new Uint8ClampedArray(source);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4 + 3;
      if (source[i] === 0) continue;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height) sum += source[(ny * width + nx) * 4 + 3];
        }
      }
      // Fully surrounded pixels stay opaque; the outline fades to zero.
      data[i] = Math.max(0, Math.min(source[i], (sum / 9 - 110) * 1.76));
    }
  }
  return { width, height, data };
}

export function subjectBounds(image: Raster): Bounds | null {
  const { width, height, data } = image;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] < SOLID) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

const MAX_TILT = 18;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Angle, in radians, that brings a slightly tilted garment upright.
 * Most garments mirror left to right, so the axis of symmetry comes first; long shapes
 * without one, such as a scarf or a single boot, use their main axis. Returns 0 otherwise.
 */
export function uprightAngle(image: Raster): number {
  const { width, height, data } = image;
  const step = Math.max(1, Math.floor(Math.max(width, height) / 160));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      if (data[(y * width + x) * 4 + 3] < SOLID) continue;
      xs.push(x);
      ys.push(y);
    }
  }
  if (xs.length < 50) return 0;
  const mx = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const my = ys.reduce((sum, y) => sum + y, 0) / ys.length;

  // Share of the silhouette that lands on itself when mirrored across an axis tilted by `degrees`.
  const symmetry = (degrees: number): number => {
    const cos = Math.cos(radians(2 * degrees));
    const sin = Math.sin(radians(2 * degrees));
    let hits = 0;
    for (let i = 0; i < xs.length; i += 1) {
      const dx = xs[i] - mx;
      const dy = ys[i] - my;
      const x = Math.round(mx - dx * cos - dy * sin);
      const y = Math.round(my - dx * sin + dy * cos);
      if (x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] >= SOLID) hits += 1;
    }
    return hits / xs.length;
  };
  const straight = symmetry(0);
  let best = 0;
  let bestScore = straight;
  const consider = (degrees: number) => {
    const score = symmetry(degrees);
    if (score > bestScore) {
      best = degrees;
      bestScore = score;
    }
  };
  for (let degrees = -MAX_TILT; degrees <= MAX_TILT; degrees += 1) consider(degrees);
  const coarse = best;
  for (let offset = -0.75; offset <= 0.75; offset += 0.25) consider(coarse + offset);
  if (bestScore > 0.9) return bestScore - straight > 0.008 ? -radians(best) : 0;

  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    xx += (xs[i] - mx) ** 2;
    yy += (ys[i] - my) ** 2;
    xy += (xs[i] - mx) * (ys[i] - my);
  }
  const spread = Math.hypot(xx - yy, 2 * xy);
  const major = (xx + yy + spread) / 2;
  const minor = (xx + yy - spread) / 2;
  if (minor <= 0 || Math.sqrt(major / minor) < 1.6) return 0;
  const axis = 0.5 * Math.atan2(2 * xy, xx - yy);
  const quarter = Math.PI / 2;
  const tilt = axis - Math.round(axis / quarter) * quarter;
  return Math.abs(tilt) > radians(MAX_TILT) || Math.abs(tilt) < 0.01 ? 0 : -tilt;
}

export interface FrameOptions {
  /** Length in pixels of the longest side of the result. */
  longSide: number;
  /** Empty border, as a fraction of the longest side. */
  margin: number;
  /** Fixed width/height ratio; by default the frame hugs the subject. */
  aspect?: number;
}

/** Straightens, crops, centres and resamples the subject. */
export function frameSubject(image: Raster, angle: number, options: FrameOptions): Raster | null {
  const upright = angle === 0 ? image : rotate(image, angle);
  const bounds = subjectBounds(upright);
  if (!bounds) return null;

  const pad = Math.max(bounds.width, bounds.height) * options.margin;
  let frameWidth = bounds.width + pad * 2;
  let frameHeight = bounds.height + pad * 2;
  if (options.aspect) {
    if (frameWidth / frameHeight > options.aspect) frameHeight = frameWidth / options.aspect;
    else frameWidth = frameHeight * options.aspect;
  }
  const scale = options.longSide / Math.max(frameWidth, frameHeight);
  const width = Math.round(frameWidth * scale);
  const height = Math.round(frameHeight * scale);
  const originX = bounds.x + bounds.width / 2 - frameWidth / 2;
  const originY = bounds.y + bounds.height / 2 - frameHeight / 2;
  return resample(upright, width, height, (x, y) => [originX + (x + 0.5) / scale - 0.5, originY + (y + 0.5) / scale - 0.5]);
}

function rotate(image: Raster, angle: number): Raster {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const width = Math.ceil(Math.abs(image.width * cos) + Math.abs(image.height * sin));
  const height = Math.ceil(Math.abs(image.width * sin) + Math.abs(image.height * cos));
  return resample(image, width, height, (x, y) => {
    const dx = x - width / 2;
    const dy = y - height / 2;
    return [dx * cos + dy * sin + image.width / 2, -dx * sin + dy * cos + image.height / 2];
  });
}

/** Bilinear sampling weighted by alpha, so transparent pixels never bleed into the edge. */
function resample(image: Raster, width: number, height: number, map: (x: number, y: number) => [number, number]): Raster {
  const source = image.data;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [sx, sy] = map(x, y);
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < 4; k += 1) {
        const px = x0 + (k & 1);
        const py = y0 + (k >> 1);
        if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
        const weight = (k & 1 ? sx - x0 : 1 - sx + x0) * (k >> 1 ? sy - y0 : 1 - sy + y0);
        const i = (py * image.width + px) * 4;
        const alpha = source[i + 3] * weight;
        r += source[i] * alpha;
        g += source[i + 1] * alpha;
        b += source[i + 2] * alpha;
        a += alpha;
      }
      if (a <= 0) continue;
      const o = (y * width + x) * 4;
      data[o] = r / a;
      data[o + 1] = g / a;
      data[o + 2] = b / a;
      data[o + 3] = a;
    }
  }
  return { width, height, data };
}

/** Evens out exposure of dull or dark photos. Gains are capped so the garment keeps its real colour. */
export function balanceExposure(image: Raster): Raster {
  const data = new Uint8ClampedArray(image.data);
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < SOLID) continue;
    histogram[Math.max(data[i], data[i + 1], data[i + 2])] += 1;
    count += 1;
  }
  if (count === 0) return { ...image, data };
  const percentile = (share: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v += 1) {
      seen += histogram[v];
      if (seen >= count * share) return v;
    }
    return 255;
  };
  const high = percentile(0.98);
  // Dark garments are meant to be dark: only mid-tones that miss some light are lifted.
  const gain = high > 110 ? Math.min(1.18, 238 / high) : Math.min(1.08, 238 / Math.max(1, high));
  if (gain <= 1.01) return { ...image, data };
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c += 1) data[i + c] = data[i + c] * gain;
  }
  return { ...image, data };
}

export interface Palette {
  primary: string;
  secondary: string | null;
}

/** Dominant colours of the visible pixels, by k-means in Lab space. */
export function extractPalette(image: Raster): Palette {
  const { data } = image;
  const points: (Lab & { r: number; g: number; b2: number })[] = [];
  const step = Math.max(1, Math.floor((image.width * image.height) / 6000)) * 4;
  for (let i = 0; i < data.length; i += step) {
    if (data[i + 3] < 240) continue;
    points.push({ ...rgbToLab(data[i], data[i + 1], data[i + 2]), r: data[i], g: data[i + 1], b2: data[i + 2] });
  }
  if (points.length === 0) return { primary: '#8C8F94', secondary: null };

  const byLight = [...points].sort((p, q) => p.l - q.l);
  let centers: Lab[] = [0.1, 0.35, 0.65, 0.9].map((share) => byLight[Math.floor((points.length - 1) * share)]);
  const owner = new Uint8Array(points.length);
  const squared = (p: Lab, q: Lab) => (p.l - q.l) ** 2 * 0.5 + (p.a - q.a) ** 2 + (p.b - q.b) ** 2;
  for (let round = 0; round < 10; round += 1) {
    const sums = centers.map(() => ({ l: 0, a: 0, b: 0, n: 0 }));
    points.forEach((point, index) => {
      let best = 0;
      for (let c = 1; c < centers.length; c += 1) {
        if (squared(point, centers[c]) < squared(point, centers[best])) best = c;
      }
      owner[index] = best;
      sums[best].l += point.l;
      sums[best].a += point.a;
      sums[best].b += point.b;
      sums[best].n += 1;
    });
    centers = centers.map((center, c) =>
      sums[c].n ? { l: sums[c].l / sums[c].n, a: sums[c].a / sums[c].n, b: sums[c].b / sums[c].n } : center,
    );
  }

  // Folds and shadows split one fabric into several clusters: merge the ones that look alike.
  const groups: { center: Lab; r: number; g: number; b: number; n: number }[] = [];
  centers.forEach((center, c) => {
    const members = points.filter((_, index) => owner[index] === c);
    if (members.length === 0) return;
    const total = members.reduce(
      (sum, p) => ({ r: sum.r + p.r, g: sum.g + p.g, b: sum.b + p.b2 }), { r: 0, g: 0, b: 0 },
    );
    const twin = groups.find((group) => {
      const light = Math.abs(group.center.l - center.l);
      return Math.hypot(group.center.a - center.a, group.center.b - center.b) < 14 && light < 24;
    });
    if (twin) {
      twin.r += total.r;
      twin.g += total.g;
      twin.b += total.b;
      twin.n += members.length;
    } else {
      groups.push({ center, ...total, n: members.length });
    }
  });
  groups.sort((p, q) => q.n - p.n);
  const hex = (group: (typeof groups)[number]) => rgbToHex(group.r / group.n, group.g / group.n, group.b / group.n);
  const second = groups[1];
  return {
    primary: hex(groups[0]),
    secondary: second && second.n / points.length > 0.14 ? hex(second) : null,
  };
}

/** Pattern guess from the palette: enough to prefill the form, the user has the last word. */
export function looksPatterned(palette: Palette, image: Raster): boolean {
  if (!palette.secondary) return false;
  const { width, data } = image;
  let changes = 0;
  let visible = 0;
  for (let i = 0; i < data.length - width * 16; i += 4 * 7) {
    const j = i + width * 16;
    if (data[i + 3] < 240 || data[j + 3] < 240) continue;
    visible += 1;
    const p = rgbToLab(data[i], data[i + 1], data[i + 2]);
    const q = rgbToLab(data[j], data[j + 1], data[j + 2]);
    if (Math.abs(p.l - q.l) > 20 || Math.abs(chroma(p) - chroma(q)) > 22) changes += 1;
  }
  return visible > 0 && changes / visible > 0.1;
}
