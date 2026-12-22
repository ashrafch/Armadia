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
/** Width in pixels of the soft outline around solid pixels. */
const SOFT = 3;

/** True when the photo already carries a cutout. */
export function hasTransparency(image: Raster): boolean {
  let clear = 0;
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i] < SOLID) clear += 1;
  return clear > image.width * image.height * 0.02;
}

/**
 * Keeps the garment and parts of comparable size, such as the other shoe. Works in place.
 * Pixels are grouped by horizontal runs, far fewer than the pixels themselves.
 */
export function keepMainSubjects(image: Raster, minShare = 0.12): Raster {
  const { width, height, data } = image;
  const starts: number[] = [];
  const ends: number[] = [];
  const parent: number[] = [];
  const root = (run: number) => {
    let r = run;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };
  let above = 0;
  for (let y = 0; y < height; y += 1) {
    const rowStart = starts.length;
    for (let p = y * width, end = p + width; p < end; p += 1) {
      if (data[p * 4 + 3] < SOLID) continue;
      const start = p;
      while (p < end && data[p * 4 + 3] >= SOLID) p += 1;
      const run = starts.length;
      starts.push(start);
      ends.push(p);
      parent.push(run);
      while (above < rowStart && ends[above] <= start - width) above += 1;
      for (let k = above; k < rowStart && starts[k] < p - width; k += 1) parent[root(k)] = root(run);
    }
    above = rowStart;
  }

  const sizes = new Float64Array(starts.length);
  const weights = new Float64Array(starts.length);
  const cut = new Uint8Array(starts.length);
  for (let run = 0; run < starts.length; run += 1) {
    const r = root(run);
    const x = starts[run] % width;
    const y = (starts[run] - x) / width;
    const length = ends[run] - starts[run];
    sizes[r] += length;
    // People centre what they photograph; furniture and feet come in from the sides.
    const away = Math.hypot((x + length / 2) / width - 0.5, y / height - 0.5);
    weights[r] += length * (1 - away);
    if (x === 0 || x + length === width || y === 0 || y === height - 1) cut[r] = 1;
  }
  const main = weights.reduce((best, weight, run) => (weight > weights[best] ? run : best), 0);
  const keep = (r: number) => r === main || sizes[r] >= sizes[main] * (cut[r] && !cut[main] ? 0.5 : minShare);
  let next = 0;
  for (let run = 0; run <= starts.length; run += 1) {
    if (run < starts.length && !keep(root(run))) continue;
    // The soft outline next to a kept run stays with it.
    const from = run < starts.length ? starts[run] - SOFT : width * height;
    for (let p = next; p < from; p += 1) data[p * 4 + 3] = 0;
    next = run < starts.length ? ends[run] + SOFT : next;
  }
  return image;
}

/**
 * Evens out a jagged outline and gives it the colour of the fabric just inside, which
 * removes the tint of the old background. Works in place.
 */
export function refineEdges(image: Raster): Raster {
  const { width, height, data } = image;
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p += 1) alpha[p] = data[p * 4 + 3];
  const R = 2;
  const bounds = subjectBounds(image);
  if (!bounds) return image;
  // The frame border is where the photo ends, not an outline: it is left as it is.
  const right = Math.min(width - 1 - R, bounds.x + bounds.width + R);
  const bottom = Math.min(height - 1 - R, bounds.y + bounds.height + R);
  const down = width * R;
  const inner = (p: number) =>
    alpha[p] === 255 && alpha[p - R] === 255 && alpha[p + R] === 255 && alpha[p - down] === 255 && alpha[p + down] === 255;

  for (let y = Math.max(R, bounds.y - R); y <= bottom; y += 1) {
    for (let x = Math.max(R, bounds.x - R); x <= right; x += 1) {
      const p = y * width + x;
      const a = alpha[p];
      if (alpha[p - R] === a && alpha[p + R] === a && alpha[p - down] === a && alpha[p + down] === a &&
        alpha[p - down - R] === a && alpha[p - down + R] === a && alpha[p + down - R] === a && alpha[p + down + R] === a) continue;
      let sum = 0;
      for (let q = p - down; q <= p + down; q += width) {
        for (let d = -R; d <= R; d += 1) sum += alpha[q + d];
      }
      const soft = Math.max(0, Math.min(255, (sum / 25 - 128) * 2 + 116));
      data[p * 4 + 3] = soft;
      if (soft === 0 || inner(p)) continue;

      let r = 0;
      let g = 0;
      let b = 0;
      let total = 0;
      for (let dy = -4; dy <= 4; dy += 1) {
        for (let dx = -4; dx <= 4; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < R || ny < R || nx >= width - R || ny >= height - R) continue;
          const q = ny * width + nx;
          if (!inner(q)) continue;
          const weight = 1 / (dx * dx + dy * dy) ** 2;
          r += data[q * 4] * weight;
          g += data[q * 4 + 1] * weight;
          b += data[q * 4 + 2] * weight;
          total += weight;
        }
      }
      if (total === 0) continue;
      data[p * 4] = r / total;
      data[p * 4 + 1] = g / total;
      data[p * 4 + 2] = b / total;
    }
  }
  return image;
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

/** Central part of an image, `share` of each side long. */
export function cropMiddle({ width, height, data }: Raster, share: number): Raster {
  const w = Math.round(width * share);
  const h = Math.round(height * share);
  const left = (width - w) >> 1;
  const top = (height - h) >> 1;
  const middle = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const from = ((top + y) * width + left) * 4;
    middle.set(data.subarray(from, from + w * 4), y * w * 4);
  }
  return { width: w, height: h, data: middle };
}

export interface FrameOptions {
  /** Length in pixels of the longest side of the result. */
  longSide: number;
  /** Empty border, as a fraction of the longest side. */
  margin: number;
  /** Fixed width/height ratio; by default the frame hugs the subject. */
  aspect?: number;
}

/** Straightens, crops, centres and resamples the subject, all in one pass so it stays sharp. */
export function frameSubject(image: Raster, angle: number, options: FrameOptions): Raster | null {
  const { width: fullWidth, height: fullHeight, data: source } = image;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const include = (x: number, y: number) => {
    const u = x * cos - y * sin;
    const v = x * sin + y * cos;
    left = Math.min(left, u);
    right = Math.max(right, u);
    top = Math.min(top, v);
    bottom = Math.max(bottom, v);
  };
  // The ends of every row are enough to know the extent at any angle.
  for (let y = 0; y < fullHeight; y += 1) {
    const row = y * fullWidth;
    let start = 0;
    while (start < fullWidth && source[(row + start) * 4 + 3] < SOLID) start += 1;
    if (start === fullWidth) continue;
    let end = fullWidth - 1;
    while (source[(row + end) * 4 + 3] < SOLID) end -= 1;
    include(start, y);
    include(end, y);
  }
  if (right < left) return null;

  const subjectWidth = right - left + 1;
  const subjectHeight = bottom - top + 1;
  const pad = Math.max(subjectWidth, subjectHeight) * options.margin;
  let frameWidth = subjectWidth + pad * 2;
  let frameHeight = subjectHeight + pad * 2;
  if (options.aspect) {
    if (frameWidth / frameHeight > options.aspect) frameHeight = frameWidth / options.aspect;
    else frameWidth = frameHeight * options.aspect;
  }
  const scale = options.longSide / Math.max(frameWidth, frameHeight);
  const width = Math.round(frameWidth * scale);
  const height = Math.round(frameHeight * scale);
  const originX = (left + right + 1 - frameWidth) / 2 - 0.5;
  const originY = (top + bottom + 1 - frameHeight) / 2 - 0.5;

  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = originY + (y + 0.5) / scale;
    for (let x = 0; x < width; x += 1) {
      const u = originX + (x + 0.5) / scale;
      const sx = u * cos + v * sin;
      const sy = v * cos - u * sin;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < -1 || y0 < -1 || x0 >= fullWidth || y0 >= fullHeight) continue;
      const fx = sx - x0;
      const fy = sy - y0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      // Weighted by alpha, so transparent pixels never bleed into the edge.
      for (let k = 0; k < 4; k += 1) {
        const px = x0 + (k & 1);
        const py = y0 + (k >> 1);
        if (px < 0 || py < 0 || px >= fullWidth || py >= fullHeight) continue;
        const i = (py * fullWidth + px) * 4;
        if (source[i + 3] === 0) continue;
        const alpha = source[i + 3] * (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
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
