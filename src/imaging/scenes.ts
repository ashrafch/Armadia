/** Synthetic photos for the tests: lit, textured and noisy, with the exact silhouette known. */
import { hexToRgb } from '@/domain/color';

import type { Raster } from './raster';

type Shape = (x: number, y: number) => boolean;
type Surface = (x: number, y: number) => [number, number, number];

export interface Scene {
  photo: Raster;
  /** Share of every pixel covered by the garment, from 0 to 1. */
  truth: Float32Array;
}

export interface SceneOptions {
  width?: number;
  height?: number;
  shape: Shape;
  fabric: Surface;
  background: Surface;
  /** Darkness of the shadow cast on the background, from 0 to 1. */
  shadow?: number;
  /** Multiplies all the light that reaches a point, given in fractions of the frame. */
  light?: (u: number, v: number) => number;
  noise?: number;
  blur?: number;
}

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Smooth random field between -1 and 1. */
export function softNoise(cellX: number, cellY: number, seed: number): (x: number, y: number) => number {
  const next = random(seed);
  const grid = Float32Array.from({ length: 64 * 64 }, () => next() * 2 - 1);
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = x / cellX;
    const gy = y / cellY;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = ease(gx - x0);
    const fy = ease(gy - y0);
    const at = (i: number, j: number) => grid[((y0 + j) & 63) * 64 + ((x0 + i) & 63)];
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
  };
}

function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const pass = (from: Float32Array, lines: number, length: number, stride: number, jump: number) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line += 1) {
      const at = (i: number) => from[line * jump + Math.max(0, Math.min(length - 1, i)) * stride];
      let sum = 0;
      for (let i = -radius; i <= radius; i += 1) sum += at(i);
      for (let i = 0; i < length; i += 1) {
        to[line * jump + i * stride] = sum / (radius * 2 + 1);
        sum += at(i + radius + 1) - at(i - radius);
      }
    }
    return to;
  };
  let result = source;
  for (let round = 0; round < 2; round += 1) {
    result = pass(pass(result, height, width, 1, width), width, height, width, 1);
  }
  return result;
}

export function photograph(options: SceneOptions): Scene {
  const { width = 640, height = 800, shape, fabric, background, shadow = 0.35, light = () => 1, noise = 3, blur = 0 } = options;
  const total = width * height;
  const truth = new Float32Array(total);
  for (let p = 0; p < total; p += 1) {
    const x = p % width;
    const y = Math.floor(p / width);
    const hit = (k: number) => Number(shape(x + ((k % 3) - 1) / 3, y + (Math.floor(k / 3) - 1) / 3));
    const corners = hit(0) + hit(2) + hit(6) + hit(8);
    truth[p] = corners % 4 === 0 ? corners / 4 : (corners + hit(1) + hit(3) + hit(4) + hit(5) + hit(7)) / 9;
  }
  const shade = boxBlur(truth, width, height, Math.round(width / 45));
  const offset = Math.round(width / 70);
  const next = random(11);
  let channels: Float32Array[] = [0, 1, 2].map(() => new Float32Array(total));
  for (let p = 0; p < total; p += 1) {
    const x = p % width;
    const y = Math.floor(p / width);
    const cast = shade[Math.max(0, y - offset) * width + Math.max(0, x - offset)];
    const front = truth[p] > 0 ? fabric(x, y) : [0, 0, 0];
    const back = truth[p] < 1 ? background(x, y) : [0, 0, 0];
    const lit = light(x / width, y / height);
    for (let c = 0; c < 3; c += 1) {
      channels[c][p] = (front[c] * truth[p] + back[c] * (1 - truth[p]) * (1 - shadow * cast)) * lit;
    }
  }
  if (blur) channels = channels.map((channel) => boxBlur(channel, width, height, blur));
  const data = new Uint8ClampedArray(total * 4);
  for (let p = 0; p < total; p += 1) {
    const grain = (next() + next() + next() - 1.5) * noise * 1.6;
    for (let c = 0; c < 3; c += 1) data[p * 4 + c] = channels[c][p] + grain + (next() - 0.5) * noise;
    data[p * 4 + 3] = 255;
  }
  return { photo: { width, height, data }, truth };
}

/** One colour with soft folds. */
export function cloth(hex: string, depth = 0.1, seed = 3): Surface {
  const base = hexToRgb(hex);
  const folds = softNoise(70, 110, seed);
  return (x, y) => {
    const k = 1 + folds(x, y) * depth;
    return [base[0] * k, base[1] * k, base[2] * k];
  };
}

/** Floor boards: long grain, a tone per board and dark joints. */
export function wood(hex: string, seed = 5): Surface {
  const base = hexToRgb(hex);
  const grain = softNoise(5, 160, seed);
  const veins = softNoise(17, 260, seed + 1);
  const tone = random(seed + 2);
  const boards = Array.from({ length: 40 }, () => 1 + (tone() - 0.5) * 0.14);
  return (x, y) => {
    const joint = x % 130 < 3 ? 0.55 : 1;
    const k = (boards[Math.floor(x / 130)] + grain(x, y) * 0.07 + veins(x, y) * 0.07) * joint;
    return [base[0] * k, base[1] * k, base[2] * k];
  };
}

/** Shapes are described on a 640 x 800 frame, around its centre. */
const centred = (shape: Shape): Shape => (x, y) => shape(x - 320, y - 400);

export const shirt: Shape = centred((dx, y) => {
  const x = Math.abs(dx);
  const neck = Math.hypot(x, (y + 235) * 1.3) < 55;
  const trunk = x < 125 && y > -225 + x * 0.18 && y < 230;
  const sleeve = x >= 100 && x < 235 && y > -225 + x * 0.18 + (x - 100) * 0.55 && y < -70 + (x - 100) * 0.35;
  return !neck && (trunk || sleeve);
});

/** Standing trousers whose hems touch, so the gap between the legs is a closed hole. */
export const trousers: Shape = centred((dx, y) => {
  const x = Math.abs(dx);
  const outer = x < 95 + (y + 280) * 0.08 && y > -280 && y < 290;
  const gap = y > -80 && y < 255 && x < 26 * Math.min(1, (y + 80) / 120);
  return outer && !gap;
});

export const handbag: Shape = centred((x, y) => {
  const body = Math.abs(x) < 170 - (190 - y) * 0.08 && y > -40 && y < 190;
  const ring = Math.hypot(x, (y + 40) * 0.8);
  return body || (y <= -40 && ring > 88 && ring < 108);
});

export interface Pose {
  /** Horizontal and vertical direction of each arm from the shoulder, as offsets of elbow and hand. */
  arms?: [number, number, number, number][];
  /** Distance of each foot from the axis, in body heights. */
  stance?: number;
  /** Share of the height above the shoulders: 0.17 for an adult, more for a child. */
  neck?: number;
  hair?: boolean;
}

/** A standing person 660 pixels tall, on a 440 x 700 frame with the axis in the middle. */
export function person({ arms = [[0.05, 0.16, 0.07, 0.32]], stance = 0.05, neck = 0.15, hair = false }: Pose = {}): Raster {
  const width = 440;
  const height = 700;
  const data = new Uint8ClampedArray(width * height * 4);
  const limb = (x: number, y: number, ax: number, ay: number, bx: number, by: number, radius: number) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) < radius;
  };
  const outline = [[neck - 0.01, 0.03], [neck + 0.015, 0.035], [neck + 0.03, 0.115], [neck + 0.06, 0.125], [0.39, 0.085], [0.5, 0.1], [0.52, 0.1]];
  for (let p = 0; p < width * height; p += 1) {
    const x = ((p % width) - 220) / 660;
    const y = (Math.floor(p / width) - 20) / 660;
    const side = x < 0 ? 0 : 1;
    const away = Math.abs(x);
    let solid = Math.hypot(away / 0.048, (y - neck * 0.45) / (neck * 0.45)) < 1;
    if (hair) solid ||= away < 0.062 && y > neck * 0.3 && y < neck + 0.06;
    for (let i = 1; i < outline.length; i += 1) {
      const [y0, w0] = outline[i - 1];
      const [y1, w1] = outline[i];
      if (y >= y0 && y < y1) solid ||= away < w0 + ((w1 - w0) * (y - y0)) / (y1 - y0);
    }
    solid ||= limb(away, y, 0.053, 0.5, stance, 0.975, 0.025) || limb(away, y, 0.053, 0.5, 0.053 + (stance - 0.053) / 2, 0.73, 0.042);
    const [ex, ey, hx, hy] = arms[side] ?? arms[0];
    const top = neck + 0.055;
    solid ||= limb(away, y, 0.105, top, 0.105 + ex, top + ey, 0.021) || limb(away, y, 0.105 + ex, top + ey, 0.105 + hx, top + hy, 0.019);
    if (solid) data[p * 4 + 3] = 255;
  }
  return { width, height, data };
}
