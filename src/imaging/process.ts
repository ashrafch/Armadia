import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { BodyModel, Pattern } from '@/domain/types';

import { extractSubject } from '../../modules/cutout';
import { detectAnchors } from './body';
import { imageUri, storeBytes, storeUri } from './files';
import { encodePng, readPixels } from './pixels';
import {
  balanceExposure, extractPalette, frameSubject, hasTransparency, keepMainSubjects, looksPatterned, refineEdges,
  removePlainBackground, uprightAngle, type Raster,
} from './raster';

const WORK_SIZE = 1280;
const RESULT_SIZE = 1000;
export const BODY_ASPECT = 0.62;

/** Lets the progress animation draw between two heavy steps. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Applies the camera orientation and shrinks the photo to a workable size. */
export async function normalizePhoto(uri: string, longSide = WORK_SIZE) {
  const context = ImageManipulator.manipulate(uri);
  const full = await context.renderAsync();
  const { width, height } = full;
  if (Math.max(width, height) > longSide) {
    context.resize(width >= height ? { width: longSide } : { height: longSide });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.PNG });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Encodes a stored image for the AI server. PNG keeps the transparency of cutouts. */
export async function encodeForUpload(ref: string, transparent: boolean, longSide = 1024) {
  const context = ImageManipulator.manipulate(imageUri(ref));
  const { width, height } = await context.renderAsync();
  if (Math.max(width, height) > longSide) {
    context.resize(width >= height ? { width: longSide } : { height: longSide });
  }
  const rendered = await context.renderAsync();
  const { base64 } = await rendered.saveAsync({
    format: transparent ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.85, base64: true,
  });
  if (!base64) throw new Error('The image could not be encoded');
  return {
    mediaType: transparent ? ('image/png' as const) : ('image/jpeg' as const),
    data: base64.replace(/^data:[^,]+,/, ''),
  };
}

interface Isolated {
  raster: Raster;
  /** False when the background could not be removed with confidence. */
  clean: boolean;
}

async function isolateSubject(uri: string): Promise<Isolated> {
  const extracted = await extractSubject(uri);
  const photo = await readPixels(extracted ?? uri);
  await breathe();
  if (hasTransparency(photo)) return { raster: photo, clean: true };
  const { image, reliable } = removePlainBackground(photo);
  return { raster: reliable ? image : photo, clean: reliable };
}

export interface ProcessedGarment {
  originalImage: string;
  image: string;
  imageAspect: number;
  color: string;
  secondaryColor: string | null;
  pattern: Pattern;
  clean: boolean;
}

/** Turns a phone photo into a straightened, evenly lit garment on a transparent background. */
export async function processGarmentPhoto(uri: string): Promise<ProcessedGarment> {
  const photo = await normalizePhoto(uri);
  const { raster, clean } = await isolateSubject(photo.uri);
  const originalImage = await storeUri(photo.uri, 'png');

  if (!clean) {
    const palette = extractPalette(raster);
    return {
      originalImage, image: originalImage, imageAspect: photo.width / photo.height, color: palette.primary,
      secondaryColor: palette.secondary, pattern: 'solid', clean,
    };
  }

  await breathe();
  const subject = refineEdges(keepMainSubjects(raster));
  await breathe();
  const framed = frameSubject(subject, uprightAngle(subject), { longSide: RESULT_SIZE, margin: 0.02 });
  if (!framed) throw new Error('No garment was found in the photo');
  await breathe();
  const result = balanceExposure(framed);
  const palette = extractPalette(result);
  return {
    originalImage,
    image: await storeBytes(await encodePng(result), 'png'),
    imageAspect: result.width / result.height,
    color: palette.primary,
    secondaryColor: palette.secondary,
    pattern: looksPatterned(palette, result) ? 'other' : 'solid',
    clean,
  };
}

/** Isolates and centres the user, then finds the points garments hang from. */
export async function processBodyPhoto(uri: string): Promise<{ body: BodyModel; clean: boolean }> {
  const photo = await normalizePhoto(uri);
  const { raster, clean } = await isolateSubject(photo.uri);
  const subject = clean ? refineEdges(keepMainSubjects(raster, 0.3)) : raster;
  await breathe();
  // The body is only straightened, centred and lit evenly: its shape is never altered.
  const framed = frameSubject(subject, clean ? uprightAngle(subject) : 0, {
    longSide: 1200, margin: clean ? 0.04 : 0, aspect: BODY_ASPECT,
  });
  if (!framed) throw new Error('No person was found in the photo');
  await breathe();
  const result = balanceExposure(framed);
  return {
    clean,
    body: {
      originalImage: await storeUri(photo.uri, 'png'),
      image: await storeBytes(await encodePng(result), 'png'),
      imageAspect: result.width / result.height,
      anchors: detectAnchors(result),
    },
  };
}

/** Straightens the orientation of a furniture photo and stores it. */
export async function storeFurniturePhoto(uri: string): Promise<{ image: string; imageAspect: number }> {
  const context = ImageManipulator.manipulate(uri);
  const { width, height } = await context.renderAsync();
  if (Math.max(width, height) > 1600) context.resize(width >= height ? { width: 1600 } : { height: 1600 });
  const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return { image: await storeUri(saved.uri, 'jpg'), imageAspect: saved.width / saved.height };
}
