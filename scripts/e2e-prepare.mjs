import Database from 'better-sqlite3';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Preparation only ever touches the harness-owned database directory. Refuse
// to run against any other DATABASE_PATH so a developer cannot wipe a dev DB.
const dataDir = path.resolve(root, 'e2e', '.data');
const dbPath = path.join(dataDir, 'site.db');
const backupDirPath = path.join(dataDir, 'backups');
const requested = process.env.DATABASE_PATH;
if (
  requested !== undefined &&
  requested !== '' &&
  path.resolve(root, requested) !== dbPath
) {
  console.error(
    `e2e-prepare: DATABASE_PATH must be unset or ${path.relative(root, dbPath)}; ` +
      `refusing to touch "${requested}".`,
  );
  process.exit(1);
}
const requestedBackupDir = process.env.BACKUP_DIR;
if (
  requestedBackupDir !== undefined &&
  requestedBackupDir !== '' &&
  path.resolve(root, requestedBackupDir) !== backupDirPath
) {
  console.error(
    `e2e-prepare: BACKUP_DIR must be unset or ${path.relative(root, backupDirPath)}; ` +
      `refusing to touch "${requestedBackupDir}".`,
  );
  process.exit(1);
}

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
  const starInsert = sqlite.prepare(
    'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
  );
  const fetchedAt = new Date(now).toISOString();
  const repoStars = {
    'mojoaar/atlascmdb': 12,
    'mojoaar/clutch': 9,
    'mojoaar/hucore': 7,
    'mojoaar/icloud-mailflow': 14,
    'mojoaar/pillar': 11,
    'mojoaar/rtop': 21,
    'mojoaar/sigrun': 5,
  };
  for (const [repo, stars] of Object.entries(repoStars)) {
    starInsert.run(`stars:${repo}`, JSON.stringify({ stars }), fetchedAt);
  }
} finally {
  sqlite.close();
}

console.log(`e2e database prepared at ${dbPath}`);
