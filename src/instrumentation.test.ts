import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from './instrumentation';

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(() => ({})),
  runMigrations: vi.fn(),
  ensureBootstrapAdmin: vi.fn(async () => {}),
  startResourceSampler: vi.fn(() => null),
  startBackupScheduler: vi.fn(() => null),
}));

vi.mock('./db/client', () => ({ getDb: mocks.getDb }));
vi.mock('./db/migrate', () => ({ runMigrations: mocks.runMigrations }));
vi.mock('./auth/bootstrap', () => ({
  ensureBootstrapAdmin: mocks.ensureBootstrapAdmin,
}));
vi.mock('./lib/resources', () => ({
  startResourceSampler: mocks.startResourceSampler,
}));
vi.mock('./services/backup-scheduler', () => ({
  startBackupScheduler: mocks.startBackupScheduler,
}));

const originalEnv = {
  NEXT_RUNTIME: process.env.NEXT_RUNTIME,
  NODE_ENV: process.env.NODE_ENV,
  SESSION_SECRET: process.env.SESSION_SECRET,
  ADMIN_BOOTSTRAP_USERNAME: process.env.ADMIN_BOOTSTRAP_USERNAME,
  ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD,
};

function restoreEnv(): void {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

// Next.js augments ProcessEnv with a readonly NODE_ENV; assign through the
// index signature so tests can flip it without a type error.
function setNodeEnv(value: string): void {
  const key: string = 'NODE_ENV';
  process.env[key] = value;
}

afterEach(() => {
  vi.restoreAllMocks();
  restoreEnv();
  for (const key of Object.keys(mocks)) {
    mocks[key as keyof typeof mocks].mockReset();
  }
});

describe('instrumentation register', () => {
  it('validates env before migrations on nodejs startup without logging the secret', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    process.env.SESSION_SECRET = 'too-short-secret-value';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let error: unknown;
    try {
      await register();
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toMatch(/SESSION_SECRET/);
    expect(String(error)).not.toContain('too-short-secret-value');
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('does nothing outside the nodejs runtime', async () => {
    delete process.env.NEXT_RUNTIME;
    delete process.env.SESSION_SECRET;
    await expect(register()).resolves.toBeUndefined();
  });

  it('accepts empty bootstrap strings during startup validation', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    process.env.SESSION_SECRET = 'x'.repeat(32);
    process.env.ADMIN_BOOTSTRAP_USERNAME = '';
    process.env.ADMIN_BOOTSTRAP_PASSWORD = '';
    await expect(register()).resolves.toBeUndefined();
  });

  it('starts the backup scheduler only in the nodejs non-test runtime', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    setNodeEnv('production');
    process.env.SESSION_SECRET = 'x'.repeat(32);
    await register();
    expect(mocks.startBackupScheduler).toHaveBeenCalledTimes(1);
  });

  it('does not start the backup scheduler in the test runtime', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    setNodeEnv('test');
    process.env.SESSION_SECRET = 'x'.repeat(32);
    await register();
    expect(mocks.startBackupScheduler).not.toHaveBeenCalled();
  });
});
