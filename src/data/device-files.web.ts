import type { InputFile, OutputFile } from './device-files';

export async function createOutput(name: string): Promise<OutputFile> {
  const parts: BlobPart[] = [];
  return {
    write: async (bytes) => { parts.push(bytes as Uint8Array<ArrayBuffer>); },
    share: async () => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    },
    discard: () => { parts.length = 0; },
  };
}

export function pickInput(): Promise<InputFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? {
        use: (task) => task({
          size: file.size,
          read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
        }),
      } : null);
    };
    input.click();
  });
}

/** On the web the reference is the image itself, as a data URL. */
export const readImage = async (ref: string): Promise<Uint8Array | null> =>
  new Uint8Array(await (await fetch(ref)).arrayBuffer());

export function cleanUp(_used: Set<string>): void {}
