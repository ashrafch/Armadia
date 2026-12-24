// @ts-expect-error The app has no Node types, and should not get them for one test helper.
import { DatabaseSync } from 'node:sqlite';

/** The part of expo-sqlite the app uses, on top of the SQLite inside Node. Used by tests only. */
export function openTestDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  const flat = (values: unknown[]) => values.flat() as (string | number | null)[];
  const db = {
    execAsync: async (sql: string) => { sqlite.exec(sql); },
    runAsync: async (sql: string, ...values: unknown[]) => { sqlite.prepare(sql).run(...flat(values)); },
    getAllAsync: async (sql: string, ...values: unknown[]) => sqlite.prepare(sql).all(...flat(values)),
    getFirstAsync: async (sql: string, ...values: unknown[]) => sqlite.prepare(sql).get(...flat(values)) ?? null,
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return db;
}
