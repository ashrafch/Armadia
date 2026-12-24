import { ImageManipulator, SaveFormat, type SaveOptions } from 'expo-image-manipulator';

import type { BodyModel, GarmentType, Pattern } from '@/domain/types';

import { extractSubject } from '../../modules/cutout';
import { removePlainBackground } from './background';
import { DEFAULT_ANCHORS, detectAnchors } from './body';
import { imageUri, storeBytes, storeUri } from './files';
import { assessPhoto, evenLight, type PhotoIssue } from './light';
import { encodePng, readPixels } from './pixels';
import {
  cropMiddle, extractPalette, frameSubject, hasTransparency, keepMainSubjects, looksPatterned, refineEdges, subjectBounds,
  uprightAngle, type Raster,
} from './raster';
import { guessType } from './shape';

const WORK_SIZE = 1280;
const RESULT_SIZE = 1000;
export const BODY_ASPECT = 0.62;

/** Lets the progress animation draw between two heavy steps. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Applies the camera orientation, shrinks the photo and saves it, freeing the full-size bitmaps at once. */
async function saveScaled(uri: string, longSide: number, options: SaveOptions) {
  // Decoding at twice the target keeps 50-megapixel photos out of memory and leaves the final resize its quality.
  const context = ImageManipulator.manipulate(uri, { maxWidth: longSide * 2, maxHeight: longSide * 2 });
  const full = await context.renderAsync();
  const { width, height } = full;
  let rendered = full;
  if (Math.max(width, height) > longSide) {
    context.resize(width >= height ? { width: longSide } : { height: longSide });
    rendered = await context.renderAsync();
    full.release();
  }
  const saved = await rendered.saveAsync(options);
  rendered.release();
  context.release();
  return saved;
}

export async function normalizePhoto(uri: string, longSide = WORK_SIZE) {
  const { uri: saved, width, height } = await saveScaled(uri, longSide, { format: SaveFormat.PNG });
  return { uri: saved, width, height };
}

/** Encodes a stored image for the AI server. PNG keeps the transparency of cutouts. */
export async function encodeForUpload(ref: string, transparent: boolean, longSide = 1024) {
  const { base64 } = await saveScaled(imageUri(ref), longSide, {
    format: transparent ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.85, base64: true,
  });
  if (!base64) throw new Error('The image could not be encoded');
  return {
    mediaType: transparent ? ('image/png' as const) : ('image/jpeg' as const),
    data: base64.replace(/^data:[^,]+,/, ''),
  };
}

interface Isolated {
  /** The photo as taken. */
  photo: Raster;
  /** The cleaned-up subject, or null when it could not be told from the background. */
  subject: Raster | null;
  issues: PhotoIssue[];
}

async function isolateSubject(uri: string, minShare?: number): Promise<Isolated> {
  const extracted = await extractSubject(uri);
  const photo = await readPixels(uri);
  await breathe();
  let cutout = extracted ? await readPixels(extracted) : photo;
  const issues: PhotoIssue[] = [];
  let found = true;
  if (!hasTransparency(cutout)) {
    const { image, reliable, issue } = removePlainBackground(photo);
    cutout = image;
    found = reliable;
    if (issue) issues.push(issue);
  }
  await breathe();
  // A picture that arrives already cut out was not shot by the user, there is nothing to redo.
  if (cutout !== photo) issues.unshift(...assessPhoto(photo, found ? cutout : undefined).issues);
  await breathe();
  if (!found) return { photo, subject: null, issues };
  keepMainSubjects(cutout, minShare);
  await breathe();
  if (!subjectBounds(cutout)) return { photo, subject: null, issues: [...issues, 'low-contrast'] };
  return { photo, subject: refineEdges(cutout), issues };
}

export interface ProcessedGarment {
  originalImage: string;
  image: string;
  imageAspect: number;
  color: string;
  secondaryColor: string | null;
  pattern: Pattern;
  /** Read from the outline, or null when it could be anything. */
  guess: GarmentType | null;
  /** False when the background could not be removed with confidence: `image` is then the photo itself. */
  clean: boolean;
  /** What to tell the user before a new shot; may be filled even when the cutout is usable. */
  issues: PhotoIssue[];
}

/** Turns a phone photo into a straightened, evenly lit garment on a transparent background. */
export async function processGarmentPhoto(uri: string): Promise<ProcessedGarment> {
  const photo = await normalizePhoto(uri);
  const { photo: raster, subject, issues } = await isolateSubject(photo.uri);
  const originalImage = await storeUri(photo.uri, 'png');

  if (!subject) {
    // The middle of the photo is most likely garment, the rest is floor or wall.
    const palette = extractPalette(cropMiddle(raster, 0.4));
    return {
      originalImage, image: originalImage, imageAspect: photo.width / photo.height, color: palette.primary,
      secondaryColor: palette.secondary, pattern: 'solid', guess: null, clean: false, issues,
    };
  }

  await breathe();
  // An opened photo that was already a cutout has no surroundings to read the light from.
  if (!hasTransparency(raster)) evenLight(raster, subject, true);
  await breathe();
  const result = frameSubject(subject, uprightAngle(subject), { longSide: RESULT_SIZE, margin: 0.02 });
  if (!result) throw new Error('No garment was found in the photo');
  await breathe();
  const palette = extractPalette(result);
  return {
    originalImage,
    image: await storeBytes(await encodePng(result), 'png'),
    imageAspect: result.width / result.height,
    color: palette.primary,
    secondaryColor: palette.secondary,
    pattern: looksPatterned(palette, result) ? 'other' : 'solid',
    guess: guessType(result),
    clean: true,
    issues,
  };
}

/** Isolates and centres the user, then finds the points garments hang from. */
export async function processBodyPhoto(uri: string): Promise<{ body: BodyModel; clean: boolean; issues: PhotoIssue[] }> {
  const photo = await normalizePhoto(uri);
  const { photo: raster, subject, issues } = await isolateSubject(photo.uri, 0.3);
  await breathe();
  // The wall behind a person is lit differently from the person, so only the exposure is corrected.
  if (subject && !hasTransparency(raster)) evenLight(raster, subject, false);
  await breathe();
  // The body is only straightened, centred and lit better: its shape is never altered.
  const result = frameSubject(subject ?? raster, subject ? uprightAngle(subject) : 0, {
    longSide: 1200, margin: subject ? 0.04 : 0, aspect: BODY_ASPECT,
  });
  if (!result) throw new Error('No person was found in the photo');
  await breathe();
  return {
    clean: subject !== null,
    issues,
    body: {
      originalImage: await storeUri(photo.uri, 'png'),
      image: await storeBytes(await encodePng(result), 'png'),
      imageAspect: result.width / result.height,
      anchors: subject ? detectAnchors(result) : DEFAULT_ANCHORS,
    },
  };
}

/** Straightens the orientation of a furniture photo and stores it. */
export async function storeFurniturePhoto(uri: string): Promise<{ image: string; imageAspect: number }> {
  const saved = await saveScaled(uri, 1600, { format: SaveFormat.JPEG, compress: 0.85 });
  return { image: await storeUri(saved.uri, 'jpg'), imageAspect: saved.width / saved.height };
}
