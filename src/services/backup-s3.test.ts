import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../lib/env';
import { AppError } from '../lib/errors';
import { BackupTargetError } from './backup-targets';
import { createS3Target, normalizeS3Prefix } from './backup-s3';

const FILENAME = 'mainsite-20261221-000000.sqlite';

function s3Env(overrides: Partial<Env> = {}): Env {
  return {
    BACKUP_S3_BUCKET: 'my-bucket',
    BACKUP_S3_ACCESS_KEY_ID: 'access-key',
    BACKUP_S3_SECRET_ACCESS_KEY: 'secret-key',
    BACKUP_S3_REGION: 'us-east-1',
    BACKUP_S3_PREFIX: 'mainsite-backups/',
    BACKUP_S3_ENDPOINT: undefined,
    BACKUP_S3_FORCE_PATH_STYLE: false,
    ...overrides,
  } as Env;
}

function makeClient() {
  return { send: vi.fn() } as unknown as S3Client;
}

describe('normalizeS3Prefix', () => {
  it('defaults to mainsite-backups/ and allows empty', () => {
    expect(normalizeS3Prefix(undefined)).toBe('mainsite-backups/');
    expect(normalizeS3Prefix('')).toBe('');
    expect(normalizeS3Prefix('   ')).toBe('');
  });

  it('trims leading slashes and ensures a single trailing slash', () => {
    expect(normalizeS3Prefix('foo')).toBe('foo/');
    expect(normalizeS3Prefix('/foo')).toBe('foo/');
    expect(normalizeS3Prefix('foo/')).toBe('foo/');
    expect(normalizeS3Prefix('//foo//')).toBe('foo/');
  });

  it('rejects dot-dot segments and control characters', () => {
    for (const bad of ['..', 'a/../b', '/../', 'a\x00b']) {
      expect(() => normalizeS3Prefix(bad), bad).toThrow(AppError);
    }
  });
});

describe('createS3Target', () => {
  it('returns null unless bucket, access key, and secret key are all non-empty', () => {
    expect(createS3Target(s3Env({ BACKUP_S3_BUCKET: undefined }))).toBeNull();
    expect(
      createS3Target(s3Env({ BACKUP_S3_ACCESS_KEY_ID: undefined })),
    ).toBeNull();
    expect(
      createS3Target(s3Env({ BACKUP_S3_SECRET_ACCESS_KEY: undefined })),
    ).toBeNull();
    expect(createS3Target(s3Env({ BACKUP_S3_BUCKET: '  ' }))).toBeNull();
    expect(
      createS3Target(s3Env({ BACKUP_S3_SECRET_ACCESS_KEY: '' })),
    ).toBeNull();
    expect(
      createS3Target(s3Env({ BACKUP_S3_SECRET_ACCESS_KEY: '   ' })),
    ).toBeNull();
  });

  it('builds a target with a safe path label that never exposes credentials', () => {
    const target = createS3Target(s3Env(), makeClient());
    expect(target).not.toBeNull();
    expect(target!.id).toBe('s3');
    expect(target!.label).toBe('S3');
    expect(target!.pathLabel).toBe('S3 my-bucket/mainsite-backups/');
    expect(target!.pathLabel).not.toContain('access-key');
    expect(target!.pathLabel).not.toContain('secret-key');
  });

  it('uploads via PutObjectCommand with the prefixed key and buffer body', async () => {
    const client = makeClient();
    (client.send as ReturnType<typeof vi.fn>).mockResolvedValueOnce({});

    const target = createS3Target(s3Env(), client)!;
    await target.upload(FILENAME, Buffer.from('payload'));

    expect(client.send).toHaveBeenCalledTimes(1);
    const command = (client.send as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input.Bucket).toBe('my-bucket');
    expect(command.input.Key).toBe(`mainsite-backups/${FILENAME}`);
    expect(Buffer.from(command.input.Body)).toEqual(Buffer.from('payload'));
  });

  it('lists with pagination and filters to matching filenames', async () => {
    const client = makeClient();
    const send = client.send as ReturnType<typeof vi.fn>;
    send
      .mockResolvedValueOnce({
        Contents: [
          {
            Key: `mainsite-backups/${FILENAME}`,
            Size: 100,
            LastModified: new Date('2026-12-21T00:00:00Z'),
          },
        ],
        IsTruncated: true,
        NextContinuationToken: 'next-token',
      })
      .mockResolvedValueOnce({
        Contents: [
          {
            Key: 'mainsite-backups/notes.txt',
            Size: 1,
            LastModified: new Date(),
          },
        ],
        IsTruncated: false,
      });

    const target = createS3Target(s3Env(), client)!;
    const entries = await target.list();

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toBeInstanceOf(ListObjectsV2Command);
    expect(send.mock.calls[0][0].input.ContinuationToken).toBeUndefined();
    expect(send.mock.calls[1][0].input.ContinuationToken).toBe('next-token');
    expect(entries).toEqual([
      {
        source: 's3',
        filename: FILENAME,
        sizeBytes: 100,
        modifiedAt: '2026-12-21T00:00:00.000Z',
      },
    ]);
  });

  it('downloads an object body into a buffer', async () => {
    const client = makeClient();
    (client.send as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) },
    });

    const target = createS3Target(s3Env(), client)!;
    const buffer = await target.download(FILENAME);

    const command = (client.send as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input.Key).toBe(`mainsite-backups/${FILENAME}`);
    expect(buffer).toEqual(Buffer.from([1, 2, 3]));
  });

  it('prunes only entries older than the cutoff', async () => {
    const client = makeClient();
    const send = client.send as ReturnType<typeof vi.fn>;
    const oldFile = 'mainsite-20261101-000000.sqlite';
    const newFile = 'mainsite-20261220-000000.sqlite';
    send
      .mockResolvedValueOnce({
        Contents: [
          {
            Key: `mainsite-backups/${oldFile}`,
            Size: 1,
            LastModified: new Date('2026-11-01T00:00:00Z'),
          },
          {
            Key: `mainsite-backups/${newFile}`,
            Size: 1,
            LastModified: new Date('2026-12-20T00:00:00Z'),
          },
        ],
        IsTruncated: false,
      })
      .mockResolvedValueOnce({});

    const target = createS3Target(s3Env(), client)!;
    const deleted = await target.prune(new Date('2026-12-01T00:00:00Z'));

    expect(deleted).toEqual([oldFile]);
    expect(send).toHaveBeenCalledTimes(2);
    const deleteCommand = send.mock.calls[1][0];
    expect(deleteCommand).toBeInstanceOf(DeleteObjectCommand);
    expect(deleteCommand.input.Key).toBe(`mainsite-backups/${oldFile}`);
  });

  it('lists and prunes .sqlite.gz.enc objects while ignoring temp/traversal keys', async () => {
    const client = makeClient();
    const send = client.send as ReturnType<typeof vi.fn>;
    const oldEnc = 'mainsite-20261101-000000.sqlite.gz.enc';
    const newEnc = 'mainsite-20261220-000000.sqlite.gz.enc';
    send
      .mockResolvedValueOnce({
        Contents: [
          {
            Key: `mainsite-backups/${oldEnc}`,
            Size: 10,
            LastModified: new Date('2026-11-01T00:00:00Z'),
          },
          {
            Key: `mainsite-backups/${newEnc}`,
            Size: 10,
            LastModified: new Date('2026-12-20T00:00:00Z'),
          },
          {
            Key: `mainsite-backups/${FILENAME}.tmp`,
            Size: 10,
            LastModified: new Date('2026-11-01T00:00:00Z'),
          },
          {
            Key: 'mainsite-backups/../evil.sqlite.gz.enc',
            Size: 10,
            LastModified: new Date('2026-11-01T00:00:00Z'),
          },
        ],
        IsTruncated: false,
      })
      .mockResolvedValueOnce({});

    const target = createS3Target(s3Env(), client)!;
    const deleted = await target.prune(new Date('2026-12-01T00:00:00Z'));

    expect(deleted).toEqual([oldEnc]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].input.Key).toBe(`mainsite-backups/${oldEnc}`);
  });

  it('sanitizes failures into a safe code without leaking upstream details', async () => {
    const client = makeClient();
    (client.send as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error('secret upstream detail'),
    );

    const target = createS3Target(s3Env(), client)!;
    let error: unknown;
    try {
      await target.upload(FILENAME, Buffer.from('x'));
      expect.unreachable();
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(BackupTargetError);
    expect((error as BackupTargetError).code).toBe('s3_upload_failed');
    expect((error as Error).message).not.toContain('secret');
  });
});
