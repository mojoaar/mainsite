import Database from 'better-sqlite3';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/client';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  BACKUP_FILENAME_PATTERN,
  createLocalBackup,
  listBackupRuns,
  listLocalBackups,
  pruneLocalBackups,
  resolveBackupDir,
  restoreBackupFile,
  restoreLocalBackup,
  validateBackupFile,
} from './backups';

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

afterEach(() => {
  vi.useRealTimers();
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
