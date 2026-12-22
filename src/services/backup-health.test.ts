import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import { recordBackupRun } from './backups';
import { getBackupHealth } from './backup-health';

const tempDirs: string[] = [];

function makeBackupDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-backup-health-'));
  tempDirs.push(dir);
  process.env.BACKUP_DIR = dir;
  return dir;
}

afterEach(() => {
  delete process.env.BACKUP_ENABLED;
  delete process.env.BACKUP_DIR;
  delete process.env.BACKUP_HEALTH_STALE_AFTER_HOURS;
  resetTestDb();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('getBackupHealth', () => {
  it('returns disabled when BACKUP_ENABLED=false', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      process.env.BACKUP_ENABLED = 'false';
      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health).toEqual({
        status: 'disabled',
        enabled: false,
        lastRunAt: null,
        lastSuccessAt: null,
        lastError: null,
        localBackupCount: 0,
        staleAfterHours: 36,
      });
    });
  });

  it('returns never when enabled and no runs exist', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health).toEqual({
        status: 'never',
        enabled: true,
        lastRunAt: null,
        lastSuccessAt: null,
        lastError: null,
        localBackupCount: 0,
        staleAfterHours: 36,
      });
    });
  });

  it('returns ok with recent successful run and counts local backups', async () => {
    await withTestDb(async () => {
      const dir = makeBackupDir();
      writeFileSync(path.join(dir, 'mainsite-20261222-100000.sqlite'), 'db');
      writeFileSync(path.join(dir, 'mainsite-20261221-100000.sqlite'), 'db');
      writeFileSync(path.join(dir, 'ignore-me.txt'), 'nope');

      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261222-100000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        webdavStatus: 'ok',
        s3Status: 'not_configured',
        startedAt: '2026-12-22T10:00:00.000Z',
        finishedAt: '2026-12-22T10:01:00.000Z',
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health).toEqual({
        status: 'ok',
        enabled: true,
        lastRunAt: '2026-12-22T10:00:00.000Z',
        lastSuccessAt: '2026-12-22T10:01:00.000Z',
        lastError: null,
        localBackupCount: 2,
        staleAfterHours: 36,
      });
    });
  });

  it('returns error when latest run localStatus is failed and keeps previous lastSuccessAt', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261221-100000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        startedAt: '2026-12-21T10:00:00.000Z',
        finishedAt: '2026-12-21T10:01:00.000Z',
      });
      recordBackupRun({
        trigger: 'manual',
        filename: 'mainsite-20261222-100000.sqlite',
        sizeBytes: null,
        sha256: null,
        localStatus: 'failed',
        startedAt: '2026-12-22T10:00:00.000Z',
        finishedAt: '2026-12-22T10:00:05.000Z',
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('error');
      expect(health.lastRunAt).toBe('2026-12-22T10:00:00.000Z');
      expect(health.lastSuccessAt).toBe('2026-12-21T10:01:00.000Z');
      expect(health.lastError).toBe('local_backup_failed');
    });
  });

  it('returns warning when latest remote upload failed', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261222-100000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        webdavStatus: 'failed',
        s3Status: 'ok',
        error: 'webdav_upload_failed',
        startedAt: '2026-12-22T10:00:00.000Z',
        finishedAt: '2026-12-22T10:01:00.000Z',
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('warning');
      expect(health.lastError).toBe('webdav_upload_failed');
    });
  });

  it('returns warning when latest run is incomplete (finishedAt === null)', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      recordBackupRun({
        trigger: 'manual',
        filename: 'mainsite-20261222-110000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        startedAt: '2026-12-22T11:00:00.000Z',
        finishedAt: null,
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('warning');
      expect(health.lastError).toBeNull();
    });
  });

  it('returns warning when latest success is older than BACKUP_HEALTH_STALE_AFTER_HOURS', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      process.env.BACKUP_HEALTH_STALE_AFTER_HOURS = '12';
      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261221-100000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        startedAt: '2026-12-21T10:00:00.000Z',
        finishedAt: '2026-12-21T10:01:00.000Z',
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('warning');
      expect(health.staleAfterHours).toBe(12);
    });
  });

  it('returns warning when runs exist but none succeeded locally (no false ok)', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261222-100000.sqlite',
        sizeBytes: null,
        sha256: null,
        localStatus: 'failed',
        startedAt: '2026-12-22T10:00:00.000Z',
        finishedAt: '2026-12-22T10:00:05.000Z',
      });
      // Even if a later run somehow has finishedAt null and localStatus failed or no success exists
      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('error');
      expect(health.lastSuccessAt).toBeNull();
    });
  });

  it('sanitizes raw error messages, URLs, and credentials from lastError', async () => {
    await withTestDb(async () => {
      makeBackupDir();
      recordBackupRun({
        trigger: 'scheduled',
        filename: 'mainsite-20261222-100000.sqlite',
        sizeBytes: 123,
        sha256: 'abc',
        localStatus: 'ok',
        webdavStatus: 'failed',
        error:
          'https://user:supersecret@webdav.example.com/path failed with 401; webdav_upload_failed',
        startedAt: '2026-12-22T10:00:00.000Z',
        finishedAt: '2026-12-22T10:01:00.000Z',
      });

      const health = getBackupHealth(new Date('2026-12-22T12:00:00.000Z'));
      expect(health.status).toBe('warning');
      expect(health.lastError).toBe('webdav_upload_failed');
      expect(health.lastError).not.toContain('supersecret');
      expect(health.lastError).not.toContain('https://');
    });
  });
});
