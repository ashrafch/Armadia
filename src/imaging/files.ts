import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

/**
 * Images are stored by file name, not by absolute path: iOS moves the app
 * container on every update, which would break saved absolute paths.
 */
const folder = () => new Directory(Paths.document, 'images');

function newFile(extension: string): File {
  const directory = folder();
  if (!directory.exists) directory.create({ intermediates: true });
  return new File(directory, `${randomUUID()}.${extension}`);
}

export function imageUri(ref: string): string {
  return ref.includes(':') ? ref : new File(folder(), ref).uri;
}

export async function storeBytes(bytes: Uint8Array, extension: 'png' | 'jpg'): Promise<string> {
  const file = newFile(extension);
  await file.write(bytes);
  return file.name;
}

/** Copies a temporary image into permanent storage. */
export async function storeUri(uri: string, extension: 'png' | 'jpg'): Promise<string> {
  const file = newFile(extension);
  await new File(uri).copy(file);
  return file.name;
}

/** Writes received base64 data to a temporary file and returns its uri. */
export async function temporaryImage(base64: string, extension: 'png' | 'jpg'): Promise<string> {
  const file = new File(Paths.cache, `${randomUUID()}.${extension}`);
  await file.write(base64, { encoding: 'base64' });
  return file.uri;
}

export function deleteImage(ref: string | null): void {
  if (!ref || ref.includes(':')) return;
  try {
    const file = new File(folder(), ref);
    if (file.exists) file.delete();
  } catch (error) {
    // A leftover file is harmless; failing the user's action would not be.
    console.warn('Image not deleted', error);
  }
}
