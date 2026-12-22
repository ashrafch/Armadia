import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import { imageUri } from '@/imaging/files';

import type { ByteSource } from './zip';

/** A file being exported. `share` hands it to the user, `discard` throws it away. */
export interface OutputFile {
  write: (bytes: Uint8Array) => Promise<void>;
  share: () => Promise<void>;
  discard: () => void;
}

export interface InputFile {
  /** Opens the file, runs the task and closes it again. */
  use: <T>(task: (source: ByteSource) => Promise<T>) => Promise<T>;
}

const DAY = 86_400_000;
const exportsFolder = () => new Directory(Paths.cache, 'backup');

export async function createOutput(name: string): Promise<OutputFile> {
  const folder = exportsFolder();
  if (folder.exists) folder.delete();
  folder.create({ intermediates: true });
  const file = new File(folder, name);
  file.create();
  const handle = file.open(FileMode.WriteOnly);
  return {
    write: (bytes) => handle.writeBytes(bytes),
    // The file stays in the cache: the app that receives it may still be reading when the sheet closes.
    share: async () => {
      handle.close();
      await shareAsync(file.uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: 'Salva il backup di Armadia' });
    },
    discard: () => {
      handle.close();
      if (file.exists) file.delete();
    },
  };
}

/** Any file can be picked: cloud drives often hide the real type of a ZIP. */
export async function pickInput(): Promise<InputFile | null> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return null;
  const file = picked.result;
  return {
    use: async (task) => {
      const handle = file.open(FileMode.ReadOnly);
      try {
        // Some cloud drives only stream the file and report no size.
        const { size } = handle;
        if (!size) throw new Error('The file cannot be read at random positions');
        return await task({
          size,
          read: (offset, length) => {
            handle.offset = offset;
            return handle.readBytes(length);
          },
        });
      } finally {
        handle.close();
      }
    },
  };
}

/** Bytes of a stored image, or null when its file is gone. */
export async function readImage(ref: string): Promise<Uint8Array | null> {
  const file = new File(imageUri(ref));
  return file.exists ? file.bytes() : null;
}

/**
 * Removes photos no row uses, left behind by abandoned drafts or an interrupted write, and old exports.
 * Only safe at startup, when no screen holds a photo that is not saved yet.
 */
export function cleanUp(used: Set<string>): void {
  try {
    // Without a single photo in use the database may be new: leave the files alone.
    const images = new File(imageUri('any')).parentDirectory;
    if (used.size > 0 && images.exists) {
      for (const item of images.list()) if (item instanceof File && !used.has(item.name)) item.delete();
    }
    const folder = exportsFolder();
    if (!folder.exists) return;
    for (const item of folder.list()) {
      if (item instanceof File && Date.now() - (item.modificationTime ?? 0) > DAY) item.delete();
    }
  } catch (error) {
    // Leftover files are harmless; not opening the wardrobe would not be.
    console.warn('Unused files not deleted', error);
  }
}
