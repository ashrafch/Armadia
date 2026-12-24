import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

/**
 * Migrations run in order and are never edited after a release: add a new one instead.
 * The array index plus one is the schema version stored in `PRAGMA user_version`.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE furniture (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    room TEXT NOT NULL,
    image TEXT,
    image_aspect REAL NOT NULL,
    width_cm REAL NOT NULL,
    height_cm REAL NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE slots (
    id TEXT PRIMARY KEY NOT NULL,
    furniture_id TEXT NOT NULL REFERENCES furniture(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    kind TEXT NOT NULL,
    x REAL NOT NULL, y REAL NOT NULL, w REAL NOT NULL, h REAL NOT NULL,
    capacity REAL NOT NULL
  );
  CREATE INDEX slots_furniture ON slots(furniture_id);
  CREATE TABLE garments (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    color TEXT NOT NULL,
    secondary_color TEXT,
    pattern TEXT NOT NULL,
    fabric TEXT NOT NULL,
    brand TEXT NOT NULL,
    size TEXT NOT NULL,
    warmth INTEGER NOT NULL,
    formality INTEGER NOT NULL,
    seasons TEXT NOT NULL,
    waterproof INTEGER NOT NULL,
    favorite INTEGER NOT NULL,
    status TEXT NOT NULL,
    price REAL,
    notes TEXT NOT NULL,
    original_image TEXT,
    image TEXT,
    image_aspect REAL NOT NULL,
    slot_id TEXT REFERENCES slots(id) ON DELETE SET NULL,
    fit TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX garments_slot ON garments(slot_id);
  CREATE TABLE outfits (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    garment_ids TEXT NOT NULL,
    favorite INTEGER NOT NULL,
    render_image TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE wear_log (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    garment_ids TEXT NOT NULL,
    outfit_id TEXT
  );
  CREATE INDEX wear_log_date ON wear_log(date);
  CREATE TABLE plans (
    date TEXT PRIMARY KEY NOT NULL,
    outfit_id TEXT NOT NULL REFERENCES outfits(id) ON DELETE CASCADE
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
];

let connection: Promise<SQLiteDatabase> | null = null;

async function open(): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync('armadia.db');
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let version = row?.user_version ?? 0; version < MIGRATIONS.length; version += 1) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
  return db;
}

export function database(): Promise<SQLiteDatabase> {
  connection ??= open().catch((error) => {
    connection = null;
    throw error;
  });
  return connection;
}

let tail: Promise<unknown> = Promise.resolve();

/** Runs a task after every task queued before it, so it never sees half of somebody else's work. */
export function inOrder<T>(task: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = tail.then(async () => task(await database()));
  tail = run.catch(() => undefined);
  return run;
}

/**
 * Runs a group of writes as one transaction, then `commit`, before anything queued later.
 * SQLite has a single connection here, so two overlapping transactions would fail.
 */
export function write<T>(task: (db: SQLiteDatabase) => Promise<T>, commit?: (result: T) => void): Promise<T> {
  return inOrder(async (db) => {
    let result!: T;
    await db.withTransactionAsync(async () => { result = await task(db); });
    commit?.(result);
    return result;
  });
}
