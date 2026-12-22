// On web the reference is the image itself, as a data URL.
const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const mime = (extension: 'png' | 'jpg') => (extension === 'png' ? 'image/png' : 'image/jpeg');

export const imageUri = (ref: string): string => ref;

export const storeBytes = (bytes: Uint8Array, extension: 'png' | 'jpg'): Promise<string> =>
  toDataUrl(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime(extension) }));

export const storeUri = async (uri: string, _extension: 'png' | 'jpg'): Promise<string> =>
  toDataUrl(await (await fetch(uri)).blob());

export const temporaryImage = async (base64: string, extension: 'png' | 'jpg'): Promise<string> =>
  `data:${mime(extension)};base64,${base64}`;

export function deleteImage(_ref: string | null): void {}
