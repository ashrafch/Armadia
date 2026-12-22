/**
 * The app sends at most 1568 px. Up to 1600 px Claude never resizes a picture, so the pixel boxes it returns match the
 * upload exactly, and nobody can send a huge canvas that compresses to a few bytes.
 */
export const MAX_SIDE = 1600;
export const MIN_SIDE = 32;

export interface Measured {
  mediaType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

const PNG_START = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');
/** Start-of-frame markers are C0 to CF, except these three. */
const NOT_A_FRAME = new Set([0xc4, 0xc8, 0xcc]);

/** Reads the real type and size from the header, without decompressing anything. */
export function measure(base64: string): Measured | null {
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > 24 && bytes.subarray(0, 8).equals(PNG_START) && bytes.toString('latin1', 12, 16) === 'IHDR') {
    return { mediaType: 'image/png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
    } else if (marker >= 0xc0 && marker <= 0xcf && !NOT_A_FRAME.has(marker)) {
      return { mediaType: 'image/jpeg', height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    } else {
      at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  return null;
}
