/**
 * Plain ZIP files whose entries are stored without compression: photos are already compressed.
 * Entries are written and read one at a time, so memory stays at the size of one photo.
 */
export interface ByteSource {
  size: number;
  read: (offset: number, length: number) => Promise<Uint8Array>;
}

export interface ZipEntry {
  size: number;
  crc: number;
  /** Position of the local header. */
  offset: number;
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
/** 1 January 1980, the first day a ZIP can express. */
const DATE = 0x21;
const MAX_ENTRIES = 0xffff;
const MAX_BYTES = 0xffffffff;
const MAX_DIRECTORY = 16 * 1024 * 1024;
/** No photo or list of rows comes near this; it keeps a crafted file from filling the memory. */
const MAX_ENTRY = 64 * 1024 * 1024;

// Four tables let the loop take four bytes at a time, which matters over hundreds of megabytes.
const TABLES = Array.from({ length: 4 }, () => new Uint32Array(256));
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  TABLES[0][index] = value;
}
for (let index = 0; index < 256; index += 1) {
  for (let table = 1; table < 4; table += 1) {
    const previous = TABLES[table - 1][index];
    TABLES[table][index] = (previous >>> 8) ^ TABLES[0][previous & 0xff];
  }
}

export function crc32(bytes: Uint8Array): number {
  const [t0, t1, t2, t3] = TABLES;
  const { length } = bytes;
  let crc = -1;
  let index = 0;
  for (; index + 4 <= length; index += 4) {
    crc ^= bytes[index] | (bytes[index + 1] << 8) | (bytes[index + 2] << 16) | (bytes[index + 3] << 24);
    crc = t3[crc & 0xff] ^ t2[(crc >>> 8) & 0xff] ^ t1[(crc >>> 16) & 0xff] ^ t0[crc >>> 24];
  }
  for (; index < length; index += 1) crc = (crc >>> 8) ^ t0[(crc ^ bytes[index]) & 0xff];
  return (crc ^ -1) >>> 0;
}

/** Fields shared by the local and the central header, from "version needed" to "extra length". */
function writeCommon(view: DataView, at: number, entry: ZipEntry, nameLength: number): void {
  view.setUint16(at, 20, true);
  view.setUint16(at + 8, DATE, true);
  view.setUint32(at + 10, entry.crc, true);
  view.setUint32(at + 14, entry.size, true);
  view.setUint32(at + 18, entry.size, true);
  view.setUint16(at + 22, nameLength, true);
}

export class ZipWriter {
  private entries: { name: Uint8Array; entry: ZipEntry }[] = [];
  private offset = 0;

  constructor(private readonly output: (bytes: Uint8Array) => Promise<void>) {}

  private async put(bytes: Uint8Array): Promise<void> {
    if (this.offset + bytes.length > MAX_BYTES) throw new Error('The archive is larger than 4 GB');
    await this.output(bytes);
    this.offset += bytes.length;
  }

  /** `name` must be plain ASCII. */
  async add(name: string, bytes: Uint8Array): Promise<void> {
    if (this.entries.length === MAX_ENTRIES || bytes.length > MAX_ENTRY) throw new Error(`${name} does not fit in the archive`);
    const encoded = new TextEncoder().encode(name);
    const entry = { size: bytes.length, crc: crc32(bytes), offset: this.offset };
    const header = new Uint8Array(LOCAL_SIZE + encoded.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, LOCAL, true);
    writeCommon(view, 4, entry, encoded.length);
    header.set(encoded, LOCAL_SIZE);
    await this.put(header);
    await this.put(bytes);
    this.entries.push({ name: encoded, entry });
  }

  async finish(): Promise<void> {
    const start = this.offset;
    const length = this.entries.reduce((sum, { name }) => sum + CENTRAL_SIZE + name.length, 0);
    const tail = new Uint8Array(length + END_SIZE);
    const view = new DataView(tail.buffer);
    let at = 0;
    for (const { name, entry } of this.entries) {
      view.setUint32(at, CENTRAL, true);
      view.setUint16(at + 4, 20, true);
      writeCommon(view, at + 6, entry, name.length);
      view.setUint32(at + 42, entry.offset, true);
      tail.set(name, at + CENTRAL_SIZE);
      at += CENTRAL_SIZE + name.length;
    }
    view.setUint32(at, END, true);
    view.setUint16(at + 8, this.entries.length, true);
    view.setUint16(at + 10, this.entries.length, true);
    view.setUint32(at + 12, length, true);
    view.setUint32(at + 16, start, true);
    await this.put(tail);
  }
}

async function readExactly(source: ByteSource, offset: number, length: number): Promise<DataView> {
  if (offset < 0 || offset + length > source.size) throw new Error('The archive is truncated');
  const bytes = await source.read(offset, length);
  if (bytes.length !== length) throw new Error('The archive is truncated');
  return new DataView(bytes.buffer, bytes.byteOffset, length);
}

/** Lists the entries. Returns null when the file is not a ZIP at all, throws when it is a broken one. */
export async function openZip(source: ByteSource): Promise<Map<string, ZipEntry> | null> {
  if (source.size < END_SIZE || (await readExactly(source, 0, 4)).getUint32(0, true) !== LOCAL) return null;
  const end = await readExactly(source, source.size - END_SIZE, END_SIZE);
  const count = end.getUint16(10, true);
  const length = end.getUint32(12, true);
  const start = end.getUint32(16, true);
  if (end.getUint32(0, true) !== END || start + length + END_SIZE !== source.size || length > MAX_DIRECTORY) {
    throw new Error('The archive has no valid directory');
  }

  const directory = await readExactly(source, start, length);
  const entries = new Map<string, ZipEntry>();
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + CENTRAL_SIZE > length || directory.getUint32(at, true) !== CENTRAL) throw new Error('The archive directory is broken');
    const nameLength = directory.getUint16(at + 28, true);
    const next = at + CENTRAL_SIZE + nameLength + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true);
    if (next > length) throw new Error('The archive directory is broken');
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, directory.byteOffset + at + CENTRAL_SIZE, nameLength));
    if (directory.getUint16(at + 10, true) !== 0) throw new Error(`${name} is compressed`);
    if (entries.has(name)) throw new Error(`${name} appears twice`);
    entries.set(name, {
      crc: directory.getUint32(at + 16, true), size: directory.getUint32(at + 24, true), offset: directory.getUint32(at + 42, true),
    });
    at = next;
  }
  return entries;
}

/** Reads one entry and checks it against its checksum. */
export async function readEntry(source: ByteSource, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.size > MAX_ENTRY) throw new Error('An entry is too large');
  const header = await readExactly(source, entry.offset, LOCAL_SIZE);
  if (header.getUint32(0, true) !== LOCAL) throw new Error('An entry has no header');
  const start = entry.offset + LOCAL_SIZE + header.getUint16(26, true) + header.getUint16(28, true);
  const view = await readExactly(source, start, entry.size);
  const bytes = new Uint8Array(view.buffer, view.byteOffset, entry.size);
  if (crc32(bytes) !== entry.crc) throw new Error('An entry is corrupted');
  return bytes;
}
