import { toDay } from '@/domain/dates';
import { deleteImage, storeBytes } from '@/imaging/files';

import { BackupError, imageType, mapImages, readArchive, writeBackup, type BackupSummary } from './backup-format';
import { inOrder } from './database';
import { createOutput, pickInput, readImage } from './device-files';
import { loadAll } from './repository';
import { useStore } from './store';
import { readEntry } from './zip';

export { BackupError, type BackupSummary } from './backup-format';

/** Writes one file with data and photos and opens the system share sheet (download on the web). */
export async function exportBackup(): Promise<BackupSummary> {
  const now = new Date();
  try {
    const { settings: _, ...data } = await inOrder(loadAll);
    const { city, body } = useStore.getState().settings;
    const file = await createOutput(`Armadia-${toDay(now)}.zip`);
    try {
      const summary = await writeBackup(file.write, { ...data, city, body }, now.toISOString(), readImage);
      await file.share();
      return summary;
    } catch (error) {
      file.discard();
      throw error;
    }
  } catch (error) {
    console.error('Backup failed', error);
    throw new BackupError('Non sono riuscito a creare la copia. Controlla di avere spazio libero sul telefono e riprova.');
  }
}

/** Lets the user pick a file and checks it completely. null = cancelled. Throws BackupError with an Italian message. */
export async function readBackup(): Promise<{ summary: BackupSummary; restore: () => Promise<void> } | null> {
  const file = await pickInput();
  if (!file) return null;
  let backup: Awaited<ReturnType<typeof readArchive>>;
  try {
    backup = await file.use(readArchive);
  } catch (error) {
    if (error instanceof BackupError) throw error;
    console.error('Backup not readable', error);
    throw new BackupError('Non riesco ad aprire questo file. Se è su un servizio cloud, scaricalo sul telefono e riprova.');
  }

  /** Photos get new names next to the current ones, then a single transaction switches the data over. */
  const restore = async () => {
    const stored: string[] = [];
    try {
      const { city, body, ...data } = await file.use((source) => mapImages(backup.contents, async (name) => {
        const bytes = await readEntry(source, backup.images.get(name)!);
        const type = imageType(bytes);
        if (!type) throw new Error(`${name} is not an image`);
        const ref = await storeBytes(bytes, type);
        stored.push(ref);
        return ref;
      }));
      await useStore.getState().replaceAll(data, { city, body, welcomed: true });
    } catch (error) {
      stored.forEach(deleteImage);
      console.error('Restore failed', error);
      throw new BackupError('Non sono riuscito a ripristinare la copia. I dati di prima sono ancora al loro posto. Controlla di avere spazio libero e riprova.');
    }
  };
  return { summary: backup.summary, restore };
}
