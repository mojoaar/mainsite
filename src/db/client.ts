import Database from 'better-sqlite3';
import {
  drizzle,
  type BetterSQLite3Database,
} from 'drizzle-orm/better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { getEnv } from '../lib/env';
import * as schema from './schema';

export type DrizzleDb = BetterSQLite3Database<typeof schema> & {
  $client: Database.Database;
};
export type Db = DrizzleDb & Omit<Database.Database, 'transaction'>;

// Keep the connection on globalThis so duplicate route bundles share one handle
// that closeDb (used by restore) can actually close before swapping the file.
const globalDb = globalThis as typeof globalThis & {
  __mainsiteDb?: Db | null;
};

function createDb(): Db {
  const { DATABASE_PATH } = getEnv();
  if (DATABASE_PATH !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(DATABASE_PATH)), { recursive: true });
  }
  const raw = new Database(DATABASE_PATH);
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  raw.pragma('busy_timeout = 5000');
  const drizzleDb = drizzle(raw, { schema });
  return new Proxy(drizzleDb, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      const value = Reflect.get(raw, prop, raw);
      return typeof value === 'function' ? value.bind(raw) : value;
    },
  }) as unknown as Db;
}

export function hasOpenDb(): boolean {
  return Boolean(globalDb.__mainsiteDb?.$client.open);
}

export function getDb(): Db {
  if (!globalDb.__mainsiteDb) globalDb.__mainsiteDb = createDb();
  return globalDb.__mainsiteDb;
}

export function closeDb(): void {
  const db = globalDb.__mainsiteDb;
  if (!db) return;
  if (db.$client.open) db.$client.close();
  globalDb.__mainsiteDb = null;
}

export { runMigrations } from './migrate';
