import { getEnv } from '../lib/env';
import { createS3Target, normalizeS3Prefix } from './backup-s3';
import { createWebdavTarget, normalizeWebdavPath } from './backup-webdav';

export const BACKUP_FILENAME_PATTERN = /^mainsite-\d{8}-\d{6}\.sqlite$/;

export interface RemoteBackupEntry {
  source: 'webdav' | 's3';
  filename: string;
  sizeBytes: number | null;
  modifiedAt: string | null;
}

export interface BackupTarget {
  id: 'webdav' | 's3';
  label: string;
  pathLabel: string;
  upload(filename: string, data: Buffer): Promise<void>;
  list(): Promise<RemoteBackupEntry[]>;
  download(filename: string): Promise<Buffer>;
  prune(olderThan: Date): Promise<string[]>;
}

// Carries a sanitized machine-readable code; the message is a fixed, safe
// string that never includes URLs, upstream bodies, or credentials.
export class BackupTargetError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'BackupTargetError';
    this.code = code;
  }
}

export function getBackupTargets(): BackupTarget[] {
  const env = getEnv();
  const targets: BackupTarget[] = [];
  const webdav = createWebdavTarget(env);
  if (webdav) targets.push(webdav);
  const s3 = createS3Target(env);
  if (s3) targets.push(s3);
  return targets;
}

export interface BackupTargetSummary {
  id: 'webdav' | 's3';
  configured: boolean;
  pathLabel: string;
}

export function backupTargetSummaries(): BackupTargetSummary[] {
  const env = getEnv();
  const webdav = createWebdavTarget(env);
  const s3 = createS3Target(env);
  return [
    {
      id: 'webdav',
      configured: webdav !== null,
      pathLabel: webdav
        ? webdav.pathLabel
        : `WebDAV ${normalizeWebdavPath(env.BACKUP_WEBDAV_PATH)}`,
    },
    {
      id: 's3',
      configured: s3 !== null,
      pathLabel: s3
        ? s3.pathLabel
        : `S3 ${normalizeS3Prefix(env.BACKUP_S3_PREFIX)}`,
    },
  ];
}
