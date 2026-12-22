import { getEnv, type Env } from '../lib/env';
import { createS3Target, normalizeS3Prefix } from './backup-s3';
import { createWebdavTarget, normalizeWebdavPath } from './backup-webdav';

export const BACKUP_FILENAME_PATTERN = /^mainsite-\d{8}-\d{6}\.sqlite$/;
export const ENCRYPTED_BACKUP_SUFFIX = '.gz.enc';
export const REMOTE_BACKUP_FILENAME_PATTERN =
  /^mainsite-\d{8}-\d{6}\.sqlite(?:\.gz\.enc)?$/;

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

interface ResolvedTarget {
  id: 'webdav' | 's3';
  configured: boolean;
  target: BackupTarget | null;
  errorCode: string | null;
  pathLabel: string;
}

function unavailableTarget(
  id: 'webdav' | 's3',
  code: string,
  label: string,
): BackupTarget {
  const pathLabel = `${label} (invalid configuration)`;
  const fail = async (): Promise<never> => {
    throw new BackupTargetError(code, `${label} configuration is invalid`);
  };
  return {
    id,
    label,
    pathLabel,
    upload: fail,
    list: fail,
    download: fail,
    prune: fail,
  };
}

function resolveWebdav(env: Env): ResolvedTarget {
  try {
    const target = createWebdavTarget(env);
    if (target) {
      return {
        id: 'webdav',
        configured: true,
        target,
        errorCode: null,
        pathLabel: target.pathLabel,
      };
    }
    let pathLabel = 'WebDAV (invalid path)';
    try {
      pathLabel = `WebDAV ${normalizeWebdavPath(env.BACKUP_WEBDAV_PATH)}`;
    } catch {
      // Keep the safe fixed label; never echo the invalid path.
    }
    return {
      id: 'webdav',
      configured: false,
      target: null,
      errorCode: null,
      pathLabel,
    };
  } catch {
    return {
      id: 'webdav',
      configured: true,
      target: null,
      errorCode: 'webdav_invalid_config',
      pathLabel: 'WebDAV (invalid configuration)',
    };
  }
}

function resolveS3(env: Env): ResolvedTarget {
  try {
    const target = createS3Target(env);
    if (target) {
      return {
        id: 's3',
        configured: true,
        target,
        errorCode: null,
        pathLabel: target.pathLabel,
      };
    }
    let pathLabel = 'S3 (invalid prefix)';
    try {
      pathLabel = `S3 ${normalizeS3Prefix(env.BACKUP_S3_PREFIX)}`;
    } catch {
      // Keep the safe fixed label; never echo the invalid prefix.
    }
    return {
      id: 's3',
      configured: false,
      target: null,
      errorCode: null,
      pathLabel,
    };
  } catch {
    return {
      id: 's3',
      configured: true,
      target: null,
      errorCode: 's3_invalid_config',
      pathLabel: 'S3 (invalid configuration)',
    };
  }
}

export function getBackupTargets(): BackupTarget[] {
  const env = getEnv();
  return [resolveWebdav(env), resolveS3(env)].flatMap((resolved) => {
    if (resolved.target) return [resolved.target];
    if (resolved.errorCode) {
      return [
        unavailableTarget(
          resolved.id,
          resolved.errorCode,
          resolved.id === 'webdav' ? 'WebDAV' : 'S3',
        ),
      ];
    }
    return [];
  });
}

export interface BackupTargetSummary {
  id: 'webdav' | 's3';
  configured: boolean;
  pathLabel: string;
}

export function backupTargetSummaries(): BackupTargetSummary[] {
  const env = getEnv();
  return [resolveWebdav(env), resolveS3(env)].map(
    ({ id, configured, pathLabel }) => ({ id, configured, pathLabel }),
  );
}
