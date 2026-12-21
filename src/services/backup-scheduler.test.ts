import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startBackupScheduler, stopBackupScheduler } from './backup-scheduler';
import { runBackup } from './backups';

const mocks = vi.hoisted(() => ({
  runBackup: vi.fn(async () => ({})),
}));

vi.mock('./backups', () => ({
  runBackup: mocks.runBackup,
}));

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(32));
  vi.stubEnv('BACKUP_ENABLED', 'true');
  vi.stubEnv('BACKUP_SCHEDULE', '0 3 * * *');
});

afterEach(() => {
  stopBackupScheduler();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  mocks.runBackup.mockReset();
});

describe('backup scheduler', () => {
  it('returns null and schedules nothing when backups are disabled', () => {
    vi.stubEnv('BACKUP_ENABLED', 'false');
    expect(startBackupScheduler()).toBeNull();
    expect(stopBackupScheduler()).toBeUndefined();
  });

  it('schedules a valid cron and invokes runBackup when it fires', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    vi.stubEnv('BACKUP_SCHEDULE', '* * * * * *');

    const stop = startBackupScheduler();
    expect(stop).toEqual(expect.any(Function));

    await vi.advanceTimersByTimeAsync(1000);
    expect(runBackup).toHaveBeenCalledTimes(1);
    expect(runBackup).toHaveBeenCalledWith('scheduled');

    stop?.();
  });

  it('logs a safe warning and returns null for an invalid schedule', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('BACKUP_SCHEDULE', '61 25 * * *');

    expect(() => startBackupScheduler()).not.toThrow();
    expect(startBackupScheduler()).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('invalid_schedule'),
    );
  });

  it('logs a safe structured error when a scheduled backup fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.runBackup.mockRejectedValue(new Error('secret-token-in-message'));
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    vi.stubEnv('BACKUP_SCHEDULE', '* * * * * *');

    const stop = startBackupScheduler();
    await vi.advanceTimersByTimeAsync(1000);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('backup_failed'),
    );
    expect(String(errorSpy.mock.calls[0]?.[0])).not.toContain('secret-token');
    stop?.();
  });

  it('is idempotent and a stop clears the job so it can restart', () => {
    const first = startBackupScheduler();
    expect(first).toEqual(expect.any(Function));
    expect(startBackupScheduler()).toBeNull();

    stopBackupScheduler();
    const restarted = startBackupScheduler();
    expect(restarted).toEqual(expect.any(Function));
    restarted?.();
  });
});
