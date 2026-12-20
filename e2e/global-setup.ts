import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export default async function globalSetup() {
  const dataDir = path.resolve(process.cwd(), 'e2e/.data');
  rmSync(dataDir, { recursive: true, force: true });
  mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'site.db');
  const env = { ...process.env, DATABASE_PATH: dbPath };

  execFileSync('node', ['scripts/migrate.mjs'], {
    cwd: process.cwd(),
    env,
    stdio: 'pipe',
  });
  execFileSync('node', ['scripts/seed.mjs'], {
    cwd: process.cwd(),
    env,
    stdio: 'pipe',
  });

  const sqlite = new Database(dbPath);
  try {
    const now = Date.now();
    const insert = sqlite.prepare(`
      INSERT INTO resource_samples (
        ts, cpu_percent, memory_used_bytes, memory_limit_bytes,
        data_used_bytes, database_bytes, wal_bytes, shm_bytes,
        other_data_bytes, uptime_seconds, network_ingress_bps,
        network_egress_bps
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insert.run(
      now - 10 * 60 * 1000,
      1,
      2048,
      4096,
      4096,
      2048,
      1024,
      1024,
      0,
      1000,
      100,
      50,
    );
    insert.run(
      now - 5 * 60 * 1000,
      5,
      4096,
      8192,
      8192,
      4096,
      2048,
      2048,
      0,
      2000,
      200,
      100,
    );
  } finally {
    sqlite.close();
  }
}
