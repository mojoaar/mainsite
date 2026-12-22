import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BACKUP_FILENAME_PATTERN,
  ENCRYPTED_BACKUP_SUFFIX,
  REMOTE_BACKUP_FILENAME_PATTERN,
  backupTargetSummaries,
  getBackupTargets,
} from './backup-targets';

const BACKUP_KEYS = [
  'BACKUP_WEBDAV_URL',
  'BACKUP_WEBDAV_USERNAME',
  'BACKUP_WEBDAV_PASSWORD',
  'BACKUP_WEBDAV_PATH',
  'BACKUP_S3_BUCKET',
  'BACKUP_S3_ACCESS_KEY_ID',
  'BACKUP_S3_SECRET_ACCESS_KEY',
  'BACKUP_S3_PREFIX',
  'BACKUP_S3_ENDPOINT',
  'BACKUP_S3_REGION',
  'BACKUP_S3_FORCE_PATH_STYLE',
] as const;

beforeEach(() => {
  process.env.SESSION_SECRET = 'x'.repeat(32);
});

afterEach(() => {
  for (const key of BACKUP_KEYS) delete process.env[key];
  delete process.env.SESSION_SECRET;
});

describe('getBackupTargets', () => {
  it('returns no targets when nothing is configured', () => {
    expect(getBackupTargets()).toEqual([]);
  });

  it('returns only the WebDAV target when configured', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
    });
    const targets = getBackupTargets();
    expect(targets.map((target) => target.id)).toEqual(['webdav']);
  });

  it('returns only the S3 target when configured', () => {
    Object.assign(process.env, {
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    });
    const targets = getBackupTargets();
    expect(targets.map((target) => target.id)).toEqual(['s3']);
  });

  it('returns both targets when both are configured', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    });
    expect(getBackupTargets().map((target) => target.id)).toEqual([
      'webdav',
      's3',
    ]);
  });

  it('keeps a healthy target when the other target configuration is invalid', async () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'ftp://invalid.example',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
    });
    const targets = getBackupTargets();
    expect(targets.map((target) => target.id)).toEqual(['webdav', 's3']);
    const webdav = targets.find((target) => target.id === 'webdav')!;
    const s3 = targets.find((target) => target.id === 's3')!;
    expect(webdav.pathLabel).toBe('WebDAV (invalid configuration)');
    expect(s3.pathLabel).toBe('S3 my-bucket/mainsite-backups/');
    await expect(
      webdav.upload('mainsite-20261221-000000.sqlite', Buffer.from('x')),
    ).rejects.toMatchObject({ code: 'webdav_invalid_config' });
  });

  it('keeps a healthy WebDAV target when S3 config is invalid', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
      BACKUP_S3_PREFIX: '../bad',
    });
    const targets = getBackupTargets();
    expect(targets.map((target) => target.id)).toEqual(['webdav', 's3']);
    expect(targets.find((target) => target.id === 's3')?.pathLabel).toBe(
      'S3 (invalid configuration)',
    );
  });

  it('treats empty target credentials as unconfigured', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: '',
      BACKUP_WEBDAV_USERNAME: '',
      BACKUP_WEBDAV_PASSWORD: '',
      BACKUP_S3_BUCKET: '',
      BACKUP_S3_ACCESS_KEY_ID: '',
      BACKUP_S3_SECRET_ACCESS_KEY: '',
      BACKUP_S3_ENDPOINT: '',
    });
    expect(getBackupTargets()).toEqual([]);
    const summaries = backupTargetSummaries();
    expect(summaries.map((summary) => summary.configured)).toEqual([
      false,
      false,
    ]);
  });
});

describe('backupTargetSummaries', () => {
  it('shows the default WebDAV path even when not configured, without credentials', () => {
    const summaries = backupTargetSummaries();
    const webdav = summaries.find((summary) => summary.id === 'webdav')!;
    expect(webdav.configured).toBe(false);
    expect(webdav.pathLabel).toBe('WebDAV /mainsite-backups/');
    expect(webdav.pathLabel).not.toContain('user');
  });

  it('shows a configured WebDAV path without credentials', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_WEBDAV_PATH: '/custom/',
    });
    const summaries = backupTargetSummaries();
    const webdav = summaries.find((summary) => summary.id === 'webdav')!;
    expect(webdav.configured).toBe(true);
    expect(webdav.pathLabel).toBe('WebDAV /custom/');
    expect(webdav.pathLabel).not.toContain('user');
    expect(webdav.pathLabel).not.toContain('secret');
  });

  it('shows safe labels for invalid unconfigured paths', () => {
    process.env.BACKUP_WEBDAV_PATH = '../bad';
    process.env.BACKUP_S3_PREFIX = '../bad';
    const summaries = backupTargetSummaries();
    const webdav = summaries.find((summary) => summary.id === 'webdav')!;
    const s3 = summaries.find((summary) => summary.id === 's3')!;
    expect(webdav).toEqual({
      id: 'webdav',
      configured: false,
      pathLabel: 'WebDAV (invalid path)',
    });
    expect(s3).toEqual({
      id: 's3',
      configured: false,
      pathLabel: 'S3 (invalid prefix)',
    });
  });

  it('shows a safe label for configured invalid targets', () => {
    Object.assign(process.env, {
      BACKUP_WEBDAV_URL: 'ftp://invalid.example',
      BACKUP_WEBDAV_USERNAME: 'user',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
      BACKUP_S3_PREFIX: '../bad',
    });
    const summaries = backupTargetSummaries();
    const webdav = summaries.find((summary) => summary.id === 'webdav')!;
    const s3 = summaries.find((summary) => summary.id === 's3')!;
    expect(webdav.pathLabel).toBe('WebDAV (invalid configuration)');
    expect(s3.pathLabel).toBe('S3 (invalid configuration)');
    expect(webdav.pathLabel).not.toContain('secret');
    expect(s3.pathLabel).not.toContain('bad');
  });
});

describe('BACKUP_FILENAME_PATTERN', () => {
  it('matches only canonical backup filenames', () => {
    expect(
      BACKUP_FILENAME_PATTERN.test('mainsite-20261221-000000.sqlite'),
    ).toBe(true);
    expect(
      BACKUP_FILENAME_PATTERN.test('mainsite-20261221-000000.sqlite.gz.enc'),
    ).toBe(false);
    expect(
      BACKUP_FILENAME_PATTERN.test('mainsite-20261221-000000.sqlite.tmp'),
    ).toBe(false);
    expect(BACKUP_FILENAME_PATTERN.test('notes.txt')).toBe(false);
    expect(
      BACKUP_FILENAME_PATTERN.test('../mainsite-20261221-000000.sqlite'),
    ).toBe(false);
  });
});

describe('REMOTE_BACKUP_FILENAME_PATTERN', () => {
  it('matches both legacy .sqlite and encrypted .sqlite.gz.enc filenames', () => {
    expect(ENCRYPTED_BACKUP_SUFFIX).toBe('.gz.enc');
    expect(
      REMOTE_BACKUP_FILENAME_PATTERN.test('mainsite-20261221-000000.sqlite'),
    ).toBe(true);
    expect(
      REMOTE_BACKUP_FILENAME_PATTERN.test(
        'mainsite-20261221-000000.sqlite.gz.enc',
      ),
    ).toBe(true);
    expect(
      REMOTE_BACKUP_FILENAME_PATTERN.test(
        'mainsite-20261221-000000.sqlite.tmp',
      ),
    ).toBe(false);
    expect(
      REMOTE_BACKUP_FILENAME_PATTERN.test(
        '../mainsite-20261221-000000.sqlite.gz.enc',
      ),
    ).toBe(false);
  });
});
