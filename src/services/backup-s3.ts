import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Env } from '../lib/env';
import { AppError } from '../lib/errors';
import {
  BackupTargetError,
  REMOTE_BACKUP_FILENAME_PATTERN,
  type BackupTarget,
  type RemoteBackupEntry,
} from './backup-targets';

export function normalizeS3Prefix(raw: string | undefined): string {
  if (raw === undefined) return 'mainsite-backups/';
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  if (/\.\./.test(trimmed) || /[\x00-\x1f\x7f]/.test(trimmed)) {
    throw new AppError('validation_error', 422, 'Invalid S3 prefix');
  }
  const stripped = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
  return stripped === '' ? '' : `${stripped}/`;
}

export function createS3Target(
  env: Env,
  client?: S3Client,
): BackupTarget | null {
  const bucket = env.BACKUP_S3_BUCKET?.trim();
  const accessKeyId = env.BACKUP_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.BACKUP_S3_SECRET_ACCESS_KEY;
  if (!bucket || !accessKeyId || !secretAccessKey?.trim()) return null;

  const region = env.BACKUP_S3_REGION?.trim() || 'us-east-1';
  const prefix = normalizeS3Prefix(env.BACKUP_S3_PREFIX);
  const endpoint = env.BACKUP_S3_ENDPOINT?.trim();
  const forcePathStyle = env.BACKUP_S3_FORCE_PATH_STYLE;

  const s3 =
    client ??
    new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
      ...(endpoint ? { endpoint, forcePathStyle } : {}),
    });

  const keyFor = (filename: string): string => `${prefix}${filename}`;

  async function upload(filename: string, data: Buffer): Promise<void> {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: keyFor(filename),
          Body: data,
        }),
      );
    } catch {
      throw new BackupTargetError('s3_upload_failed', 'S3 upload failed');
    }
  }

  async function list(): Promise<RemoteBackupEntry[]> {
    const entries: RemoteBackupEntry[] = [];
    let continuationToken: string | undefined;
    try {
      do {
        const response = await s3.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          }),
        );
        for (const object of response.Contents ?? []) {
          const key = object.Key ?? '';
          const filename = key.startsWith(prefix)
            ? key.slice(prefix.length)
            : key;
          if (!REMOTE_BACKUP_FILENAME_PATTERN.test(filename)) continue;
          entries.push({
            source: 's3',
            filename,
            sizeBytes: object.Size ?? null,
            modifiedAt: object.LastModified
              ? object.LastModified.toISOString()
              : null,
          });
        }
        continuationToken = response.IsTruncated
          ? response.NextContinuationToken
          : undefined;
      } while (continuationToken);
    } catch {
      throw new BackupTargetError('s3_list_failed', 'S3 list failed');
    }
    return entries;
  }

  async function download(filename: string): Promise<Buffer> {
    try {
      const response = await s3.send(
        new GetObjectCommand({ Bucket: bucket, Key: keyFor(filename) }),
      );
      const bytes = await response.Body?.transformToByteArray();
      return Buffer.from(bytes ?? []);
    } catch {
      throw new BackupTargetError('s3_download_failed', 'S3 download failed');
    }
  }

  async function prune(olderThan: Date): Promise<string[]> {
    let entries: RemoteBackupEntry[];
    try {
      entries = await list();
    } catch {
      throw new BackupTargetError('s3_prune_failed', 'S3 prune failed');
    }
    const deleted: string[] = [];
    for (const entry of entries) {
      if (
        !entry.modifiedAt ||
        new Date(entry.modifiedAt).getTime() >= olderThan.getTime()
      ) {
        continue;
      }
      try {
        await s3.send(
          new DeleteObjectCommand({
            Bucket: bucket,
            Key: keyFor(entry.filename),
          }),
        );
        deleted.push(entry.filename);
      } catch {
        // Skip a single failed delete and keep pruning the rest.
      }
    }
    return deleted;
  }

  return {
    id: 's3',
    label: 'S3',
    pathLabel: `S3 ${bucket}/${prefix}`,
    upload,
    list,
    download,
    prune,
  };
}
