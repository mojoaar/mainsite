import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { clearStorageStatsCache } from '../services/stats';
import { closeDb, getDb, type Db } from './client';
import { runMigrations } from './migrate';

let testDir: string | null = null;
let savedEnv: {
  databasePath: string | undefined;
  sessionSecret: string | undefined;
} | null = null;

export function resetTestDb(): void {
  clearStorageStatsCache();
  closeDb();
  if (testDir) {
    rmSync(testDir, { recursive: true, force: true });
    testDir = null;
  }
}

function restoreEnv(): void {
  if (!savedEnv) return;
  if (savedEnv.databasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = savedEnv.databasePath;
  if (savedEnv.sessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = savedEnv.sessionSecret;
  savedEnv = null;
}

export async function withTestDb<T>(
  fn: (db: Db) => Promise<T> | T,
): Promise<T> {
  resetTestDb();
  testDir = mkdtempSync(path.join(tmpdir(), 'mainsite-db-'));
  savedEnv = {
    databasePath: process.env.DATABASE_PATH,
    sessionSecret: process.env.SESSION_SECRET,
  };
  process.env.DATABASE_PATH = path.join(testDir, 'test.db');
  if (!process.env.SESSION_SECRET) {
    process.env.SESSION_SECRET = 'test-session-secret'.padEnd(32, 'x');
  }
  try {
    closeDb();
    const db = getDb();
    runMigrations(db);
    return await fn(db);
  } finally {
    resetTestDb();
    restoreEnv();
  }
}
