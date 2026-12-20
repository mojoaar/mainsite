import Database from 'better-sqlite3';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbPath = path.resolve(
  root,
  process.env.DATABASE_PATH ?? 'e2e/.data/site.db',
);
const dataDir = path.dirname(dbPath);

rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

const env = { ...process.env, DATABASE_PATH: dbPath };
for (const script of ['scripts/migrate.mjs', 'scripts/seed.mjs']) {
  execFileSync(process.execPath, [path.join(root, script)], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
}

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

console.log(`e2e database prepared at ${dbPath}`);
