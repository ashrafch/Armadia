import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hexToLab } from '@/domain/color';

import { extractSubject } from '../../modules/cutout';
import { DEFAULT_ANCHORS } from './body';
import { processBodyPhoto, processGarmentPhoto } from './process';
import { hasTransparency, type Raster } from './raster';
import { cloth, person, photograph, shirt, trousers, wood, type SceneOptions } from './scenes';

/** Decoded images by uri; the native modules are replaced by this table. */
const images = vi.hoisted(() => new Map<string, unknown>());

vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { PNG: 'png', JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => {
      const { width, height } = images.get(uri) as Raster;
      const rendered = { width, height, saveAsync: async () => ({ uri, width, height }), release: () => {} };
      return { renderAsync: async () => rendered, resize: () => {}, release: () => {} };
    },
  },
}));
vi.mock('../../modules/cutout', () => ({ extractSubject: vi.fn() }));
vi.mock('./files', () => ({
  imageUri: (ref: string) => ref, storeUri: async () => 'original', storeBytes: async () => 'result',
}));
vi.mock('./pixels', () => ({
  readPixels: async (uri: string) => {
    const image = images.get(uri) as Raster;
    return { ...image, data: image.data.slice() };
  },
  encodePng: async (image: Raster) => {
    images.set('result', image);
    return new Uint8Array();
  },
}));

const scene: SceneOptions = { shape: shirt, fabric: cloth('#2348A8'), background: cloth('#D8D4CC', 0.03) };
const result = () => images.get('result') as Raster;

beforeEach(() => {
  images.clear();
  vi.mocked(extractSubject).mockResolvedValue(null);
});

describe('processGarmentPhoto', () => {
  it('returns a cropped cutout without native segmentation', async () => {
    images.set('photo', photograph(scene).photo);
    const garment = await processGarmentPhoto('photo');
    expect(garment).toMatchObject({ clean: true, issues: [], image: 'result', originalImage: 'original', pattern: 'solid', guess: null });
    expect(garment.imageAspect).toBeCloseTo(470 / 455, 1);
    expect(hexToLab(garment.color).b).toBeLessThan(-40);
    expect(hasTransparency(result())).toBe(true);
  });

  it('reads trousers from their outline', async () => {
    images.set('photo', photograph({ ...scene, shape: trousers }).photo);
    expect(await processGarmentPhoto('photo')).toMatchObject({ clean: true, guess: 'trousers' });
  });

  it('uses the native cutout when there is one', async () => {
    const { photo, truth } = photograph({ ...scene, background: wood('#B98B56') });
    images.set('photo', photo);
    images.set('cutout', { ...photo, data: photo.data.map((value, i) => (truth[i >> 2] > 0.5 ? value : 0)) });
    vi.mocked(extractSubject).mockResolvedValue('cutout');
    expect(await processGarmentPhoto('photo')).toMatchObject({ clean: true, issues: [] });
  });

  it('gives the photo back with a reason and the colour of its middle when nothing can be cut out', async () => {
    const tiles = (x: number, y: number): [number, number, number] =>
      [[194, 36, 47], [47, 138, 76], [242, 209, 62], [28, 39, 64]][(Math.floor(x / 40) + Math.floor(y / 40) * 3) % 4] as [number, number, number];
    images.set('photo', photograph({ ...scene, background: tiles }).photo);
    const garment = await processGarmentPhoto('photo');
    expect(garment).toMatchObject({ clean: false, issues: ['busy-background'], image: 'original' });
    expect(hexToLab(garment.color).b).toBeLessThan(-40);
  });

  it('accepts a picture that is already a cutout', async () => {
    const { photo, truth } = photograph(scene);
    images.set('photo', { ...photo, data: photo.data.map((value, i) => (truth[i >> 2] > 0.5 ? value : 0)) });
    expect(await processGarmentPhoto('photo')).toMatchObject({ clean: true, issues: [] });
  });
});

describe('processBodyPhoto', () => {
  it('measures the person, and uses average proportions when the cutout fails', async () => {
    const figure = person();
    const shape = (x: number, y: number) =>
      figure.data[(Math.min(699, Math.max(0, Math.round(y))) * 440 + Math.min(439, Math.max(0, Math.round(x)))) * 4 + 3] > 0;
    images.set('photo', photograph({ ...scene, width: 440, height: 700, shape }).photo);
    const { body, clean, issues } = await processBodyPhoto('photo');
    expect({ clean, issues }).toEqual({ clean: true, issues: [] });
    expect(body.imageAspect).toBeCloseTo(0.62, 2);
    expect(body.anchors.centerX).toBeCloseTo(0.5, 1);
    expect(body.anchors).not.toEqual(DEFAULT_ANCHORS);

    images.set('photo', photograph({ ...scene, shape: () => false }).photo);
    expect(await processBodyPhoto('photo')).toMatchObject({ clean: false, issues: ['low-contrast'], body: { anchors: DEFAULT_ANCHORS } });
  });
});
