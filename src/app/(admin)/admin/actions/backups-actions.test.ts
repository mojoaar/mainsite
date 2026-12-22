import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import { adminUsers } from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import { AppError } from '../../../../lib/errors';

const mocks = vi.hoisted(() => {
  const cookieMap = new Map<string, string>();
  class RedirectSignal extends Error {
    readonly url: string;
    constructor(url: string) {
      super(url);
      this.name = 'RedirectSignal';
      this.url = url;
    }
  }
  return {
    cookieMap,
    cookieStore: {
      get: (name: string) =>
        cookieMap.has(name)
          ? { name, value: cookieMap.get(name) as string }
          : undefined,
      set: vi.fn((name: string, value: string) => {
        cookieMap.set(name, value);
      }),
      delete: vi.fn((name: string) => {
        cookieMap.delete(name);
      }),
    },
    headers: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new RedirectSignal(url);
    }),
    revalidatePath: vi.fn(),
    runBackup: vi.fn(),
    restoreLocalBackup: vi.fn(),
    restoreFromRemote: vi.fn(),
    RedirectSignal,
  };
});

vi.mock('next/headers', () => ({
  headers: () => mocks.headers(),
  cookies: () => Promise.resolve(mocks.cookieStore),
}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => mocks.redirect(url),
}));
vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mocks.revalidatePath(...args),
}));
vi.mock('../../../../services/backups', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../services/backups')>();
  return {
    ...actual,
    runBackup: mocks.runBackup,
    restoreLocalBackup: mocks.restoreLocalBackup,
    restoreFromRemote: mocks.restoreFromRemote,
  };
});

import * as backupsActions from './backups';

const originalEnv = {
  APP_URL: process.env.APP_URL,
  DATABASE_PATH: process.env.DATABASE_PATH,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    data.set(key, value);
  }
  return data;
}

async function withActionTest<T>(fn: () => Promise<T> | T): Promise<T> {
  return withTestDb(async () => {
    process.env.APP_URL = 'http://localhost:3000';
    mocks.cookieMap.clear();
    mocks.cookieStore.set.mockClear();
    mocks.cookieStore.delete.mockClear();
    mocks.headers.mockReset();
    mocks.headers.mockResolvedValue(
      new Headers({ origin: 'http://localhost:3000' }),
    );
    mocks.redirect.mockClear();
    mocks.revalidatePath.mockClear();
    mocks.runBackup.mockReset();
    mocks.restoreLocalBackup.mockReset();
    mocks.restoreFromRemote.mockReset();
    return fn();
  });
}

function seedAdmin(): typeof adminUsers.$inferSelect {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: 'hash',
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row;
}

async function setFullSession(
  admin: typeof adminUsers.$inferSelect,
): Promise<string> {
  const session = await createSession(admin.id);
  mocks.cookieMap.set(ADMIN_SESSION_COOKIE, session.token);
  return session.token;
}

afterEach(() => {
  resetTestDb();
  mocks.cookieMap.clear();
  if (originalEnv.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalEnv.APP_URL;
  if (originalEnv.DATABASE_PATH === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalEnv.DATABASE_PATH;
  if (originalEnv.SESSION_SECRET === undefined)
    delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalEnv.SESSION_SECRET;
});

const FILENAME = 'mainsite-20261221-123456.sqlite';

describe('admin backups server actions', () => {
  it('rejects a cross-origin request', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'https://evil.example' }),
      );
      await expect(
        backupsActions.createBackupAction({}, new FormData()),
      ).rejects.toMatchObject({ code: 'csrf_failed' });
      expect(mocks.runBackup).not.toHaveBeenCalled();
    });
  });

  it('redirects to login without an admin session', async () => {
    await withActionTest(async () => {
      let redirectUrl: string | null = null;
      try {
        await backupsActions.createBackupAction({}, new FormData());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/login');
      expect(mocks.runBackup).not.toHaveBeenCalled();
    });
  });

  it('creates a backup and revalidates the page', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.runBackup.mockResolvedValue({ filename: FILENAME });
      const result = await backupsActions.createBackupAction(
        {},
        new FormData(),
      );
      expect(result).toEqual({
        ok: true,
        message: `Backup created: ${FILENAME}`,
      });
      expect(mocks.runBackup).toHaveBeenCalledWith('manual');
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/backups');
    });
  });

  it('returns a safe error when the backup fails', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.runBackup.mockRejectedValue(
        new AppError('backup_failed', 500, 'Backup failed'),
      );
      const result = await backupsActions.createBackupAction(
        {},
        new FormData(),
      );
      expect(result).toEqual({ ok: false, error: 'Backup failed' });

      mocks.runBackup.mockRejectedValue(new Error('boom'));
      const generic = await backupsActions.createBackupAction(
        {},
        new FormData(),
      );
      expect(generic.ok).toBe(false);
      expect(generic.error).toBeTruthy();
    });
  });

  it('requires RESTORE confirmation and a valid filename before restoring', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);

      let result = await backupsActions.restoreBackupAction(
        {},
        formData({ source: 'local', filename: FILENAME }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/RESTORE/);

      result = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 'local',
          filename: FILENAME,
          confirmation: 'NOPE',
        }),
      );
      expect(result.ok).toBe(false);

      result = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 'local',
          filename: '../../etc/passwd',
          confirmation: 'RESTORE',
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/filename/i);

      result = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 'ftp',
          filename: FILENAME,
          confirmation: 'RESTORE',
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/source/i);

      expect(mocks.restoreLocalBackup).not.toHaveBeenCalled();
      expect(mocks.restoreFromRemote).not.toHaveBeenCalled();
      expect(mocks.cookieStore.delete).not.toHaveBeenCalled();
    });
  });

  it('restores a local backup, signs out, and redirects to login', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.restoreLocalBackup.mockResolvedValue(undefined);

      let redirectUrl: string | null = null;
      try {
        await backupsActions.restoreBackupAction(
          {},
          formData({
            source: 'local',
            filename: FILENAME,
            confirmation: 'RESTORE',
          }),
        );
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(mocks.restoreLocalBackup).toHaveBeenCalledWith(FILENAME);
      expect(mocks.cookieStore.delete).toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE,
      );
      expect(redirectUrl).toBe('/admin/login');
    });
  });

  it('dispatches a remote restore to the matching target', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.restoreFromRemote.mockResolvedValue(undefined);

      let redirectUrl: string | null = null;
      try {
        await backupsActions.restoreBackupAction(
          {},
          formData({
            source: 'webdav',
            filename: FILENAME,
            confirmation: 'RESTORE',
          }),
        );
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(mocks.restoreFromRemote).toHaveBeenCalledWith('webdav', FILENAME);
      expect(mocks.cookieStore.delete).toHaveBeenCalledWith(
        ADMIN_SESSION_COOKIE,
      );
      expect(redirectUrl).toBe('/admin/login');
    });
  });

  it('returns a safe error and keeps the session when restore fails', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.restoreLocalBackup.mockRejectedValue(
        new AppError('backup_not_found', 404, 'Backup not found'),
      );
      const result = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 'local',
          filename: FILENAME,
          confirmation: 'RESTORE',
        }),
      );
      expect(result).toEqual({ ok: false, error: 'Backup not found' });
      expect(mocks.cookieStore.delete).not.toHaveBeenCalled();
    });
  });

  it('accepts encrypted remote filenames and rejects encrypted local or traversal filenames', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.restoreFromRemote.mockResolvedValue(undefined);

      const encFilename = `${FILENAME}.gz.enc`;
      const localRes = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 'local',
          filename: encFilename,
          confirmation: 'RESTORE',
        }),
      );
      expect(localRes.ok).toBe(false);
      expect(localRes.error).toMatch(/filename/i);
      expect(mocks.restoreLocalBackup).not.toHaveBeenCalled();

      const traversalRes = await backupsActions.restoreBackupAction(
        {},
        formData({
          source: 's3',
          filename: `../${encFilename}`,
          confirmation: 'RESTORE',
        }),
      );
      expect(traversalRes.ok).toBe(false);
      expect(traversalRes.error).toMatch(/filename/i);
      expect(mocks.restoreFromRemote).not.toHaveBeenCalled();

      let redirectUrl: string | null = null;
      try {
        await backupsActions.restoreBackupAction(
          {},
          formData({
            source: 's3',
            filename: encFilename,
            confirmation: 'RESTORE',
          }),
        );
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(mocks.restoreFromRemote).toHaveBeenCalledWith('s3', encFilename);
      expect(redirectUrl).toBe('/admin/login');
    });
  });
});
