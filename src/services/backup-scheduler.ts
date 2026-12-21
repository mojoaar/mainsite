import { Cron } from 'croner';
import { getEnv } from '../lib/env';
import { AppError } from '../lib/errors';
import { runBackup } from './backups';

interface BackupSchedulerState {
  cron: Cron | null;
}

// Standalone builds can evaluate this module once per route bundle; keep the
// Cron job on globalThis so duplicate schedulers never start.
const globalScheduler = globalThis as typeof globalThis & {
  __mainsiteBackupScheduler?: BackupSchedulerState;
};
const schedulerState: BackupSchedulerState =
  (globalScheduler.__mainsiteBackupScheduler ??= {
    cron: null,
  });

function logSafeBackupError(error: unknown): void {
  console.error(
    JSON.stringify({
      category: 'backup_scheduler',
      reason: 'backup_failed',
      code: error instanceof AppError ? error.code : 'backup_failed',
    }),
  );
}

export function startBackupScheduler(): (() => void) | null {
  if (schedulerState.cron) return null;

  const env = getEnv();
  if (!env.BACKUP_ENABLED) return null;

  const validation = Cron.validate(env.BACKUP_SCHEDULE, { timezone: 'UTC' });
  if (!validation.valid) {
    console.warn(
      JSON.stringify({
        category: 'backup_scheduler',
        reason: 'invalid_schedule',
      }),
    );
    return null;
  }

  const job = new Cron(
    env.BACKUP_SCHEDULE,
    { timezone: 'UTC', protect: true },
    () => {
      void runBackup('scheduled').catch(logSafeBackupError);
    },
  );
  schedulerState.cron = job;
  return stopBackupScheduler;
}

export function stopBackupScheduler(): void {
  schedulerState.cron?.stop();
  schedulerState.cron = null;
}
