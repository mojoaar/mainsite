import { getEnv } from '../lib/env';
import { listBackupRuns, listLocalBackups, type BackupRun } from './backups';

export type BackupHealthStatus =
  'ok' | 'warning' | 'error' | 'disabled' | 'never';

export interface BackupHealth {
  status: BackupHealthStatus;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  localBackupCount: number;
  staleAfterHours: number;
}

const SAFE_ERROR_CODE_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

function sanitizeErrorCode(
  raw: string | null,
  localStatus: 'ok' | 'failed',
): string | null {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    return localStatus === 'failed' ? 'local_backup_failed' : null;
  }
  const safeParts = trimmed
    .split(';')
    .map((part) => part.trim())
    .filter((part) => SAFE_ERROR_CODE_PATTERN.test(part));
  if (safeParts.length > 0) {
    return safeParts.join('; ');
  }
  return localStatus === 'failed' ? 'local_backup_failed' : 'backup_error';
}

function compareRunsNewestFirst(a: BackupRun, b: BackupRun): number {
  if (a.startedAt !== b.startedAt) {
    return a.startedAt > b.startedAt ? -1 : 1;
  }
  return b.id - a.id;
}

export function getBackupHealth(now = new Date()): BackupHealth {
  const env = getEnv();
  const enabled = env.BACKUP_ENABLED;
  const staleAfterHours = env.BACKUP_HEALTH_STALE_AFTER_HOURS;
  const runs = [...listBackupRuns(100)].sort(compareRunsNewestFirst);
  const localBackupCount = listLocalBackups().length;

  const latestRun = runs[0] ?? null;
  const latestSuccess = runs.find((run) => run.localStatus === 'ok') ?? null;

  const lastRunAt = latestRun ? latestRun.startedAt : null;
  const lastSuccessAt = latestSuccess
    ? (latestSuccess.finishedAt ?? latestSuccess.startedAt)
    : null;
  const lastError = latestRun
    ? sanitizeErrorCode(latestRun.error, latestRun.localStatus)
    : null;

  let status: BackupHealthStatus;
  if (!enabled) {
    status = 'disabled';
  } else if (!latestRun) {
    status = 'never';
  } else if (latestRun.localStatus === 'failed') {
    status = 'error';
  } else if (
    latestRun.finishedAt === null ||
    lastError !== null ||
    latestRun.webdavStatus === 'failed' ||
    latestRun.s3Status === 'failed'
  ) {
    status = 'warning';
  } else if (!lastSuccessAt) {
    status = 'warning';
  } else {
    const successMs = Date.parse(lastSuccessAt);
    const staleMs = staleAfterHours * 3_600_000;
    status =
      Number.isNaN(successMs) || now.getTime() - successMs > staleMs
        ? 'warning'
        : 'ok';
  }

  return {
    status,
    enabled,
    lastRunAt,
    lastSuccessAt,
    lastError,
    localBackupCount,
    staleAfterHours,
  };
}
