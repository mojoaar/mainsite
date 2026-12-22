import Database from 'better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/client';
import * as schema from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { decryptBackup, encryptBackup } from './backup-crypto';
import {
  BackupTargetError,
  getBackupTargets,
  type BackupTarget,
} from './backup-targets';
import {
  BACKUP_FILENAME_PATTERN,
  createLocalBackup,
  listBackupRuns,
  listLocalBackups,
  pruneLocalBackups,
  resolveBackupDir,
  restoreBackupFile,
  restoreFromRemote,
  restoreLocalBackup,
  runBackup,
  validateBackupFile,
} from './backups';

vi.mock('./backup-targets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./backup-targets')>();
  return { ...actual, getBackupTargets: vi.fn() };
});

function makeTarget(id: 'webdav' | 's3'): BackupTarget {
  return {
    id,
    label: id === 'webdav' ? 'WebDAV' : 'S3',
    pathLabel: `${id} path`,
    upload: vi.fn<BackupTarget['upload']>(),
    list: vi.fn<BackupTarget['list']>(),
    download: vi.fn<BackupTarget['download']>(),
    prune: vi.fn<BackupTarget['prune']>(),
  };
}

function withBackupDir<T>(fn: (dir: string) => Promise<T> | T): Promise<T> {
  return withTestDb(async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-backups-'));
    const savedDir = process.env.BACKUP_DIR;
    const savedRetention = process.env.BACKUP_LOCAL_RETENTION_DAYS;
    process.env.BACKUP_DIR = dir;
    try {
      return await fn(dir);
    } finally {
      if (savedDir === undefined) delete process.env.BACKUP_DIR;
      else process.env.BACKUP_DIR = savedDir;
      if (savedRetention === undefined) {
        delete process.env.BACKUP_LOCAL_RETENTION_DAYS;
      } else {
        process.env.BACKUP_LOCAL_RETENTION_DAYS = savedRetention;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

function resetGlobalBackupQueue(): void {
  delete (globalThis as typeof globalThis & { __mainsiteBackupQueue?: unknown })
    .__mainsiteBackupQueue;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  resetGlobalBackupQueue();
  resetTestDb();
});

describe('backups service', () => {
  it('resolves the backup dir from BACKUP_DIR and creates it', async () => {
    await withTestDb(async () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-backups-'));
      const saved = process.env.BACKUP_DIR;
      process.env.BACKUP_DIR = path.join(dir, 'nested', 'backups');
      try {
        expect(resolveBackupDir()).toBe(path.join(dir, 'nested', 'backups'));
        expect(existsSync(path.join(dir, 'nested', 'backups'))).toBe(true);
      } finally {
        if (saved === undefined) delete process.env.BACKUP_DIR;
        else process.env.BACKUP_DIR = saved;
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });

  it('backs up a live database including uncheckpointed WAL writes', async () => {
    await withBackupDir(async () => {
      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);

      const result = await createLocalBackup('manual');

      expect(result.filename).toMatch(BACKUP_FILENAME_PATTERN);
      expect(existsSync(result.path)).toBe(true);
      expect(statSync(result.path).mode & 0o777).toBe(0o600);

      const check = new Database(result.path, { readonly: true });
      const row = check
        .prepare(`SELECT url FROM socials WHERE platform = ?`)
        .get('github') as { url: string } | undefined;
      check.close();
      expect(row?.url).toBe('https://example.com');
    });
  });

  it('rejects non-SQLite, corrupt, and missing-table files', async () => {
    await withBackupDir(async (dir) => {
      const junk = path.join(dir, 'junk.sqlite');
      writeFileSync(junk, 'this is not a database');
      expect(validateBackupFile(junk).ok).toBe(false);

      const corrupt = path.join(dir, 'corrupt.sqlite');
      const db = new Database(corrupt);
      db.exec('CREATE TABLE foo (id INTEGER)');
      db.close();
      expect(validateBackupFile(corrupt)).toEqual({
        ok: false,
        reason: 'missing required table: profile',
      });
    });
  });

  it('validates a real backup as ok', async () => {
    await withBackupDir(async () => {
      const result = await createLocalBackup('manual');
      expect(validateBackupFile(result.path)).toEqual({ ok: true });
    });
  });

  it('validates a snapshot in an isolated temp copy without reading or altering stale sidecars', async () => {
    await withBackupDir(async (dir) => {
      const result = await createLocalBackup('manual');
      const walPath = `${result.path}-wal`;
      const shmPath = `${result.path}-shm`;
      writeFileSync(walPath, 'stale-wal-bytes');
      writeFileSync(shmPath, 'stale-shm-bytes');

      expect(validateBackupFile(result.path)).toEqual({ ok: true });
      expect(readFileSync(walPath, 'utf8')).toBe('stale-wal-bytes');
      expect(readFileSync(shmPath, 'utf8')).toBe('stale-shm-bytes');

      const cleanCopy = path.join(dir, 'clean-copy.sqlite');
      copyFileSync(result.path, cleanCopy);
      expect(validateBackupFile(cleanCopy)).toEqual({ ok: true });
      expect(existsSync(`${cleanCopy}-wal`)).toBe(false);
      expect(existsSync(`${cleanCopy}-shm`)).toBe(false);
    });
  });

  it('removes stale sidecars for matching backup files on list and prune without touching unrelated or live DB sidecars', async () => {
    await withBackupDir(async (dir) => {
      const liveDbPath = path.resolve(process.env.DATABASE_PATH!);
      getDb()
        .prepare(
          `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
        )
        .run('github', 'https://example.com', 1);
      expect(existsSync(`${liveDbPath}-wal`)).toBe(true);
      expect(existsSync(`${liveDbPath}-shm`)).toBe(true);

      const backup = await createLocalBackup('manual');
      writeFileSync(`${backup.path}-wal`, 'stale-wal');
      writeFileSync(`${backup.path}-shm`, 'stale-shm');

      const tmpName = 'mainsite-20261221-000000.sqlite.tmp';
      const tmpPath = path.join(dir, tmpName);
      writeFileSync(tmpPath, 'tmp');
      writeFileSync(`${tmpPath}-wal`, 'stale-tmp-wal');
      writeFileSync(`${tmpPath}-shm`, 'stale-tmp-shm');

      const unrelatedWal = path.join(dir, 'notes.txt-wal');
      const unrelatedShm = path.join(dir, 'notes.txt-shm');
      writeFileSync(path.join(dir, 'notes.txt'), 'notes');
      writeFileSync(unrelatedWal, 'keep-wal');
      writeFileSync(unrelatedShm, 'keep-shm');

      const listed = listLocalBackups();
      expect(listed.map((item) => item.filename)).toEqual([backup.filename]);
      expect(existsSync(`${backup.path}-wal`)).toBe(false);
      expect(existsSync(`${backup.path}-shm`)).toBe(false);
      expect(existsSync(`${tmpPath}-wal`)).toBe(false);
      expect(existsSync(`${tmpPath}-shm`)).toBe(false);
      expect(existsSync(unrelatedWal)).toBe(true);
      expect(existsSync(unrelatedShm)).toBe(true);
      expect(existsSync(`${liveDbPath}-wal`)).toBe(true);
      expect(existsSync(`${liveDbPath}-shm`)).toBe(true);

      process.env.BACKUP_LOCAL_RETENTION_DAYS = '1';
      const oldBackup = path.join(dir, 'mainsite-20200101-000000.sqlite');
      writeFileSync(oldBackup, 'old');
      const oldTime = new Date('2020-01-01T00:00:00Z');
      utimesSync(oldBackup, oldTime, oldTime);
      writeFileSync(`${oldBackup}-wal`, 'old-wal');
      writeFileSync(`${oldBackup}-shm`, 'old-shm');

      const deleted = pruneLocalBackups(new Date('2026-12-22T00:00:00Z'));
      expect(deleted).toEqual(['mainsite-20200101-000000.sqlite']);
      expect(existsSync(`${oldBackup}-wal`)).toBe(false);
      expect(existsSync(`${oldBackup}-shm`)).toBe(false);
      expect(existsSync(unrelatedWal)).toBe(true);
      expect(existsSync(unrelatedShm)).toBe(true);
      expect(existsSync(`${liveDbPath}-wal`)).toBe(true);
      expect(existsSync(`${liveDbPath}-shm`)).toBe(true);
    });
  });

  it('restores data, runs migrations, and keeps a pre-restore safety backup', async () => {
    await withBackupDir(async (dir) => {
      const before = await createLocalBackup('manual');

      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);
      expect(
        (db.prepare(`SELECT COUNT(*) AS c FROM socials`).get() as { c: number })
          .c,
      ).toBe(1);

      await restoreLocalBackup(before.filename);

      const reopened = getDb();
      expect(
        (
          reopened.prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(0);

      // The pre-restore safety backup exists and captured the mutated state.
      const runs = listBackupRuns();
      const preRestore = runs.find((run) => run.trigger === 'pre_restore');
      expect(preRestore).toBeDefined();
      expect(preRestore?.localStatus).toBe('ok');
      const safetyPath = path.join(dir, preRestore!.filename);
      expect(existsSync(safetyPath)).toBe(true);
      const safety = new Database(safetyPath, { readonly: true });
      expect(
        (
          safety.prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(1);
      safety.close();
    });
  });

  it('restores a backup older than local retention without pruning it', async () => {
    await withBackupDir(async (dir) => {
      process.env.BACKUP_LOCAL_RETENTION_DAYS = '1';
      const selected = await createLocalBackup('manual');
      const old = new Date(Date.now() - 10 * 86_400_000);
      utimesSync(selected.path, old, old);

      await restoreLocalBackup(selected.filename);

      expect(existsSync(selected.path)).toBe(true);
      expect(validateBackupFile(selected.path)).toEqual({ ok: true });
      const preRestore = listBackupRuns().find(
        (run) => run.trigger === 'pre_restore',
      );
      expect(preRestore).toBeDefined();
      expect(preRestore?.filename).not.toBe(selected.filename);
      expect(existsSync(path.join(dir, preRestore!.filename))).toBe(true);
    });
  });

  it('applies pending migrations when restoring an older snapshot', async () => {
    await withBackupDir(async (dir) => {
      const oldMigrations = mkdtempSync(
        path.join(tmpdir(), 'mainsite-old-migrations-'),
      );
      const oldSnapshot = path.join(dir, 'mainsite-20200101-000000.sqlite');
      try {
        const source = path.join(process.cwd(), 'drizzle');
        mkdirSync(path.join(oldMigrations, 'meta'), { recursive: true });
        const journal = JSON.parse(
          readFileSync(path.join(source, 'meta', '_journal.json'), 'utf8'),
        ) as { entries: { tag: string }[] };
        const cutoff = journal.entries.findIndex(
          (entry) => entry.tag === '0005_backup_runs',
        );
        const entries = journal.entries.slice(0, cutoff);
        for (const entry of entries) {
          copyFileSync(
            path.join(source, `${entry.tag}.sql`),
            path.join(oldMigrations, `${entry.tag}.sql`),
          );
        }
        writeFileSync(
          path.join(oldMigrations, 'meta', '_journal.json'),
          JSON.stringify({ ...journal, entries }),
        );
        const raw = new Database(oldSnapshot);
        raw.pragma('journal_mode = WAL');
        migrate(drizzle(raw, { schema }), {
          migrationsFolder: oldMigrations,
        });
        raw.close();

        await restoreBackupFile(oldSnapshot);

        const tables = getDb()
          .prepare(
            `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('backup_runs', 'assets')`,
          )
          .all() as { name: string }[];
        expect(tables.map((row) => row.name).sort()).toEqual([
          'assets',
          'backup_runs',
        ]);
        expect(
          listBackupRuns().some((run) => run.trigger === 'pre_restore'),
        ).toBe(true);
      } finally {
        rmSync(oldMigrations, { recursive: true, force: true });
      }
    });
  });

  it('rejects traversal and foreign filenames for restore', async () => {
    await withBackupDir(async () => {
      await expect(restoreLocalBackup('../../etc/passwd')).rejects.toThrow();
      await expect(restoreLocalBackup('evil.sqlite')).rejects.toThrow();
      await expect(
        restoreLocalBackup('mainsite-99999999-999999.sqlite'),
      ).rejects.toThrow();
    });
  });

  it('refuses to restore an invalid file without touching live data', async () => {
    await withBackupDir(async (dir) => {
      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);

      const corrupt = path.join(dir, 'corrupt.sqlite');
      writeFileSync(corrupt, 'not a database');
      await expect(restoreBackupFile(corrupt)).rejects.toThrow(
        'Invalid backup file',
      );

      expect(
        (
          getDb().prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(1);
    });
  });

  it('lists only matching backup files and ignores temp and foreign files', async () => {
    await withBackupDir(async (dir) => {
      const result = await createLocalBackup('manual');
      writeFileSync(path.join(dir, 'mainsite-20261221-000000.sqlite.tmp'), 'x');
      writeFileSync(path.join(dir, 'foreign.sqlite'), 'x');
      writeFileSync(path.join(dir, 'notes.txt'), 'x');

      const list = listLocalBackups();
      expect(list).toHaveLength(1);
      expect(list[0].filename).toBe(result.filename);
      expect(list[0].sizeBytes).toBeGreaterThan(0);
    });
  });

  it('prunes old backups but keeps the newest and ignores non-matching files', async () => {
    await withBackupDir(async (dir) => {
      process.env.BACKUP_LOCAL_RETENTION_DAYS = '1';
      const now = new Date('2026-12-21T00:00:00Z');
      const names = [
        'mainsite-20261201-000000.sqlite',
        'mainsite-20261210-000000.sqlite',
        'mainsite-20261220-000000.sqlite',
      ];
      for (const name of names) {
        const filePath = path.join(dir, name);
        writeFileSync(filePath, 'data');
        const match = /^mainsite-(\d{4})(\d{2})(\d{2})-/u.exec(name);
        const mtime = new Date(
          Date.UTC(
            Number(match?.[1]),
            Number(match?.[2]) - 1,
            Number(match?.[3]),
          ),
        );
        utimesSync(filePath, mtime, mtime);
      }
      writeFileSync(path.join(dir, 'foreign.txt'), 'data');

      const deleted = pruneLocalBackups(now);
      expect(deleted.sort()).toEqual([
        'mainsite-20261201-000000.sqlite',
        'mainsite-20261210-000000.sqlite',
      ]);

      const remaining = readdirSync(dir).sort();
      expect(remaining).toEqual([
        'foreign.txt',
        'mainsite-20261220-000000.sqlite',
      ]);
    });
  });

  it('records a backup_runs row for each local backup', async () => {
    await withBackupDir(async () => {
      const result = await createLocalBackup('manual');
      const runs = listBackupRuns();
      expect(runs).toHaveLength(1);
      expect(runs[0].filename).toBe(result.filename);
      expect(runs[0].localStatus).toBe('ok');
      expect(runs[0].trigger).toBe('manual');
      expect(runs[0].sizeBytes).toBe(result.sizeBytes);
      expect(runs[0].sha256).toBe(result.sha256);
      expect(runs[0].webdavStatus).toBe('not_configured');
      expect(runs[0].s3Status).toBe('not_configured');
    });
  });

  it('serializes concurrent backups into distinct files', async () => {
    await withBackupDir(async () => {
      const [a, b] = await Promise.all([
        createLocalBackup('manual'),
        createLocalBackup('manual'),
      ]);
      expect(a.filename).not.toBe(b.filename);
      expect(listLocalBackups()).toHaveLength(2);
      expect(listBackupRuns()).toHaveLength(2);
    });
  });

  it('serializes backups across duplicate module instances via the global queue', async () => {
    await withBackupDir(async () => {
      vi.resetModules();
      const duplicate = await import('./backups');
      const [a, b] = await Promise.all([
        createLocalBackup('manual'),
        duplicate.createLocalBackup('manual'),
      ]);
      expect(a.filename).not.toBe(b.filename);
      expect(listLocalBackups()).toHaveLength(2);
      expect(listBackupRuns()).toHaveLength(2);
    });
  });

  it('falls back to the DATABASE_PATH sibling backups dir when BACKUP_DIR is unset', async () => {
    await withTestDb(async () => {
      const saved = process.env.BACKUP_DIR;
      delete process.env.BACKUP_DIR;
      try {
        const resolved = resolveBackupDir();
        const expectedBase = path.join(
          path.dirname(path.resolve(process.env.DATABASE_PATH!)),
          'backups',
        );
        expect(resolved).toBe(expectedBase);
        expect(existsSync(resolved)).toBe(true);
      } finally {
        if (saved === undefined) delete process.env.BACKUP_DIR;
        else process.env.BACKUP_DIR = saved;
      }
    });
  });
});

describe('backup orchestration and remote restore', () => {
  beforeEach(() => {
    vi.mocked(getBackupTargets).mockReturnValue([]);
  });

  it('uploads to configured targets and records per-target statuses', async () => {
    await withBackupDir(async () => {
      const webdav = makeTarget('webdav');
      const s3 = makeTarget('s3');
      vi.mocked(s3.upload).mockRejectedValueOnce(
        new BackupTargetError('s3_upload_failed', 'S3 upload failed'),
      );
      vi.mocked(getBackupTargets).mockReturnValue([webdav, s3]);

      const run = await runBackup('manual');

      expect(run.localStatus).toBe('ok');
      expect(run.webdavStatus).toBe('ok');
      expect(run.s3Status).toBe('failed');
      expect(run.error).toBe('s3_upload_failed');
      expect(webdav.upload).toHaveBeenCalledWith(
        expect.stringMatching(/^mainsite-\d{8}-\d{6}\.sqlite$/),
        expect.any(Buffer),
      );
      expect(s3.upload).toHaveBeenCalled();
      expect(webdav.prune).toHaveBeenCalled();
      expect(s3.prune).not.toHaveBeenCalled();

      const runs = listBackupRuns();
      expect(runs).toHaveLength(1);
      expect(runs[0].webdavStatus).toBe('ok');
      expect(runs[0].s3Status).toBe('failed');
      expect(runs[0].error).toBe('s3_upload_failed');
    });
  });

  it('records not_configured for targets that are not configured', async () => {
    await withBackupDir(async () => {
      const run = await runBackup('scheduled');
      expect(run.localStatus).toBe('ok');
      expect(run.webdavStatus).toBe('not_configured');
      expect(run.s3Status).toBe('not_configured');

      const runs = listBackupRuns();
      expect(runs[0].webdavStatus).toBe('not_configured');
      expect(runs[0].s3Status).toBe('not_configured');
    });
  });

  it('finishes the run row and keeps the queue usable after a target failure', async () => {
    await withBackupDir(async () => {
      vi.mocked(getBackupTargets).mockImplementationOnce(() => {
        throw new Error('targets unavailable');
      });
      const failed = await runBackup('manual');
      expect(failed.localStatus).toBe('ok');
      expect(failed.webdavStatus).toBe('failed');
      expect(failed.s3Status).toBe('failed');
      expect(failed.error).toBe('backup_targets_unavailable');
      expect(failed.finishedAt).not.toBeNull();
      const firstRow = listBackupRuns()[0];
      expect(firstRow.finishedAt).not.toBeNull();
      expect(firstRow.error).toBe('backup_targets_unavailable');
      expect(String(firstRow.error)).not.toContain('targets unavailable');

      const run = await runBackup('manual');
      expect(run.localStatus).toBe('ok');
      expect(run.webdavStatus).toBe('not_configured');
      expect(run.s3Status).toBe('not_configured');
    });
  });

  it('isolates an invalid target while a healthy target still uploads', async () => {
    await withBackupDir(async () => {
      vi.stubEnv('BACKUP_WEBDAV_URL', 'ftp://invalid.example');
      vi.stubEnv('BACKUP_WEBDAV_USERNAME', 'user');
      vi.stubEnv('BACKUP_WEBDAV_PASSWORD', 'secret');
      vi.stubEnv('BACKUP_S3_BUCKET', '');
      vi.stubEnv('BACKUP_S3_ACCESS_KEY_ID', '');
      vi.stubEnv('BACKUP_S3_SECRET_ACCESS_KEY', '');
      const actualTargets =
        await vi.importActual<typeof import('./backup-targets')>(
          './backup-targets',
        );
      const realTargets = actualTargets.getBackupTargets();
      expect(realTargets.map((target) => target.id)).toEqual(['webdav']);

      const s3 = makeTarget('s3');
      vi.mocked(s3.upload).mockResolvedValue();
      vi.mocked(s3.prune).mockResolvedValue([]);
      vi.mocked(getBackupTargets).mockReturnValue([...realTargets, s3]);

      const run = await runBackup('manual');

      expect(run.localStatus).toBe('ok');
      expect(run.webdavStatus).toBe('failed');
      expect(run.s3Status).toBe('ok');
      expect(run.error).toBe('webdav_invalid_config');
      expect(run.finishedAt).not.toBeNull();
      expect(s3.upload).toHaveBeenCalled();
      const row = listBackupRuns()[0];
      expect(row.webdavStatus).toBe('failed');
      expect(row.s3Status).toBe('ok');
      expect(row.error).toBe('webdav_invalid_config');
      expect(row.finishedAt).not.toBeNull();
    });
  });

  it('stores a safe local failure code without raw error details', async () => {
    await withBackupDir(async (dir) => {
      const blocker = path.join(dir, 'blocker');
      writeFileSync(blocker, 'not a directory');
      process.env.BACKUP_DIR = path.join(blocker, 'backups');

      await expect(createLocalBackup('manual')).rejects.toThrow(
        'Backup failed',
      );
      const row = listBackupRuns()[0];
      expect(row.localStatus).toBe('failed');
      expect(row.error).toBe('local_backup_failed');
    });
  });

  it('restores from a remote target by downloading and swapping the database', async () => {
    await withBackupDir(async () => {
      const before = await createLocalBackup('manual');
      const bytes = readFileSync(before.path);

      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);
      expect(
        (db.prepare(`SELECT COUNT(*) AS c FROM socials`).get() as { c: number })
          .c,
      ).toBe(1);

      const webdav = makeTarget('webdav');
      vi.mocked(webdav.list).mockResolvedValue([
        {
          source: 'webdav',
          filename: before.filename,
          sizeBytes: bytes.length,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(webdav.download).mockResolvedValue(bytes);
      vi.mocked(getBackupTargets).mockReturnValue([webdav]);

      await restoreFromRemote('webdav', before.filename);

      expect(webdav.list).toHaveBeenCalled();
      expect(webdav.download).toHaveBeenCalledWith(before.filename);
      expect(
        (
          getDb().prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(0);
    });
  });

  it('rejects remote restore for invalid filenames and unconfigured targets', async () => {
    await withBackupDir(async () => {
      await expect(
        restoreFromRemote('webdav', '../../etc/passwd'),
      ).rejects.toThrow('Invalid backup filename');
      await expect(
        restoreFromRemote('webdav', 'mainsite-20261221-000000.sqlite'),
      ).rejects.toThrow('Remote target not configured');
    });
  });

  it('restores from a healthy target when the other target config is invalid', async () => {
    await withBackupDir(async () => {
      const before = await createLocalBackup('manual');
      const bytes = readFileSync(before.path);
      vi.stubEnv('BACKUP_WEBDAV_URL', 'ftp://invalid.example');
      vi.stubEnv('BACKUP_WEBDAV_USERNAME', 'user');
      vi.stubEnv('BACKUP_WEBDAV_PASSWORD', 'secret');
      vi.stubEnv('BACKUP_S3_BUCKET', '');
      vi.stubEnv('BACKUP_S3_ACCESS_KEY_ID', '');
      vi.stubEnv('BACKUP_S3_SECRET_ACCESS_KEY', '');
      const actualTargets =
        await vi.importActual<typeof import('./backup-targets')>(
          './backup-targets',
        );
      const invalid = actualTargets.getBackupTargets();
      const s3 = makeTarget('s3');
      vi.mocked(s3.list).mockResolvedValue([
        {
          source: 's3',
          filename: before.filename,
          sizeBytes: bytes.length,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(s3.download).mockResolvedValue(bytes);
      vi.mocked(getBackupTargets).mockReturnValue([...invalid, s3]);

      await restoreFromRemote('s3', before.filename);

      expect(s3.download).toHaveBeenCalledWith(before.filename);
    });
  });

  it('does not replace a valid local copy with a corrupt remote object', async () => {
    await withBackupDir(async (dir) => {
      const existing = await createLocalBackup('manual');
      const original = readFileSync(existing.path);
      const webdav = makeTarget('webdav');
      vi.mocked(webdav.list).mockResolvedValue([
        {
          source: 'webdav',
          filename: existing.filename,
          sizeBytes: 4,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(webdav.download).mockResolvedValue(Buffer.from('junk'));
      vi.mocked(getBackupTargets).mockReturnValue([webdav]);

      await expect(
        restoreFromRemote('webdav', existing.filename),
      ).rejects.toThrow('Invalid backup file');

      expect(readFileSync(existing.path).equals(original)).toBe(true);
      expect(validateBackupFile(existing.path)).toEqual({ ok: true });
      expect(listLocalBackups().map((backup) => backup.filename)).toEqual([
        existing.filename,
      ]);
      const leftovers = readdirSync(dir).filter((name) =>
        name.includes('.restore-tmp'),
      );
      expect(leftovers).toEqual([]);
    });
  });

  it('rejects remote restore when the filename is absent remotely', async () => {
    await withBackupDir(async () => {
      const webdav = makeTarget('webdav');
      vi.mocked(webdav.list).mockResolvedValue([]);
      vi.mocked(getBackupTargets).mockReturnValue([webdav]);

      await expect(
        restoreFromRemote('webdav', 'mainsite-20261221-000000.sqlite'),
      ).rejects.toThrow('Backup not found');
      expect(webdav.download).not.toHaveBeenCalled();
    });
  });

  it('encrypts offsite uploads as .sqlite.gz.enc when BACKUP_ENCRYPTION_KEY is set', async () => {
    await withBackupDir(async (dir) => {
      const passphrase = 'encryption-key-at-least-32-chars!!';
      vi.stubEnv('BACKUP_ENCRYPTION_KEY', passphrase);
      const webdav = makeTarget('webdav');
      const s3 = makeTarget('s3');
      vi.mocked(getBackupTargets).mockReturnValue([webdav, s3]);

      const run = await runBackup('manual');

      expect(run.filename).toMatch(BACKUP_FILENAME_PATTERN);
      const expectedRemoteName = `${run.filename}.gz.enc`;
      expect(webdav.upload).toHaveBeenCalledWith(
        expectedRemoteName,
        expect.any(Buffer),
      );
      expect(s3.upload).toHaveBeenCalledWith(
        expectedRemoteName,
        expect.any(Buffer),
      );
      const uploadedBytes = vi.mocked(webdav.upload).mock.calls[0][1];
      const localBytes = readFileSync(path.join(dir, run.filename));
      expect(decryptBackup(uploadedBytes, passphrase).equals(localBytes)).toBe(
        true,
      );
    });
  });

  it('restores an encrypted remote backup when key matches and saves local .sqlite base name', async () => {
    await withBackupDir(async (dir) => {
      const passphrase = 'encryption-key-at-least-32-chars!!';
      const before = await createLocalBackup('manual');
      const rawBytes = readFileSync(before.path);
      const encryptedBytes = encryptBackup(rawBytes, passphrase);
      const remoteName = `${before.filename}.gz.enc`;
      rmSync(before.path);

      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);

      vi.stubEnv('BACKUP_ENCRYPTION_KEY', passphrase);
      const s3 = makeTarget('s3');
      vi.mocked(s3.list).mockResolvedValue([
        {
          source: 's3',
          filename: remoteName,
          sizeBytes: encryptedBytes.length,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(s3.download).mockResolvedValue(encryptedBytes);
      vi.mocked(getBackupTargets).mockReturnValue([s3]);

      await restoreFromRemote('s3', remoteName);

      expect(s3.download).toHaveBeenCalledWith(remoteName);
      expect(existsSync(path.join(dir, before.filename))).toBe(true);
      expect(existsSync(path.join(dir, remoteName))).toBe(false);
      expect(
        (
          getDb().prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(0);
    });
  });

  it('rejects encrypted remote restore on missing key, wrong key, or tampering without touching live data', async () => {
    await withBackupDir(async () => {
      const passphrase = 'encryption-key-at-least-32-chars!!';
      const before = await createLocalBackup('manual');
      const encryptedBytes = encryptBackup(
        readFileSync(before.path),
        passphrase,
      );
      const remoteName = `${before.filename}.gz.enc`;

      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);

      const webdav = makeTarget('webdav');
      vi.mocked(webdav.list).mockResolvedValue([
        {
          source: 'webdav',
          filename: remoteName,
          sizeBytes: encryptedBytes.length,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(webdav.download).mockResolvedValue(encryptedBytes);
      vi.mocked(getBackupTargets).mockReturnValue([webdav]);

      // Missing key
      vi.stubEnv('BACKUP_ENCRYPTION_KEY', '');
      await expect(restoreFromRemote('webdav', remoteName)).rejects.toThrow(
        'Encrypted backup requires BACKUP_ENCRYPTION_KEY',
      );

      // Wrong key
      vi.stubEnv('BACKUP_ENCRYPTION_KEY', 'wrong-key-at-least-32-characters!');
      await expect(restoreFromRemote('webdav', remoteName)).rejects.toThrow(
        'Invalid backup file',
      );

      // Tampered ciphertext with matching key
      const tampered = Buffer.from(encryptedBytes);
      tampered[tampered.length - 1] ^= 0xff;
      vi.mocked(webdav.download).mockResolvedValue(tampered);
      vi.stubEnv('BACKUP_ENCRYPTION_KEY', passphrase);
      await expect(restoreFromRemote('webdav', remoteName)).rejects.toThrow(
        'Invalid backup file',
      );

      expect(
        (
          getDb().prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(1);
    });
  });

  it('still restores legacy raw .sqlite remote backup when BACKUP_ENCRYPTION_KEY is set', async () => {
    await withBackupDir(async () => {
      const before = await createLocalBackup('manual');
      const rawBytes = readFileSync(before.path);

      const db = getDb();
      db.prepare(
        `INSERT INTO socials (platform, url, sort_order) VALUES (?, ?, ?)`,
      ).run('github', 'https://example.com', 1);

      vi.stubEnv('BACKUP_ENCRYPTION_KEY', 'encryption-key-at-least-32-chars!!');
      const webdav = makeTarget('webdav');
      vi.mocked(webdav.list).mockResolvedValue([
        {
          source: 'webdav',
          filename: before.filename,
          sizeBytes: rawBytes.length,
          modifiedAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(webdav.download).mockResolvedValue(rawBytes);
      vi.mocked(getBackupTargets).mockReturnValue([webdav]);

      await restoreFromRemote('webdav', before.filename);

      expect(
        (
          getDb().prepare(`SELECT COUNT(*) AS c FROM socials`).get() as {
            c: number;
          }
        ).c,
      ).toBe(0);
    });
  });
});
