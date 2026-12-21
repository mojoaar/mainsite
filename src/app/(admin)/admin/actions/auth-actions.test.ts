import { eq } from 'drizzle-orm';
import { generate } from 'otplib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_ADMIN_AVATAR_BYTES,
  confirmTotpEnrollment,
  enrollTotp,
} from '../../../../auth/account';
import { hashPassword, verifyPassword } from '../../../../auth/password';
import { resetRateLimits } from '../../../../auth/rate-limit';
import { verifyAndConsumeRecoveryCode } from '../../../../auth/recovery-codes';
import { requireAdmin } from '../../../../auth/require-admin';
import {
  ADMIN_SESSION_COOKIE,
  createSession,
  verifySessionToken,
} from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import { adminUsers } from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';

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
      set: vi.fn((name: string, value: string, options?: unknown) => {
        void options;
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

import * as authActions from './auth';

const originalEnv = {
  APP_URL: process.env.APP_URL,
  DATABASE_PATH: process.env.DATABASE_PATH,
  SESSION_SECRET: process.env.SESSION_SECRET,
  ADMIN_MFA_REQUIRED: process.env.ADMIN_MFA_REQUIRED,
};

let cachedAdminHash: Promise<string> | null = null;
function adminHash(): Promise<string> {
  cachedAdminHash ??= hashPassword('admin-password');
  return cachedAdminHash;
}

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
    delete process.env.ADMIN_MFA_REQUIRED;
    mocks.cookieMap.clear();
    mocks.cookieStore.set.mockClear();
    mocks.cookieStore.delete.mockClear();
    mocks.headers.mockReset();
    mocks.headers.mockResolvedValue(
      new Headers({ origin: 'http://localhost:3000' }),
    );
    mocks.redirect.mockClear();
    mocks.revalidatePath.mockClear();
    resetRateLimits();
    return fn();
  });
}

async function seedAdmin(): Promise<typeof adminUsers.$inferSelect> {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: await adminHash(),
      totpSecret: null,
      pendingTotpSecret: null,
      totpEnabled: false,
      lastTotpStep: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row;
}

async function enableTotp(
  admin: typeof adminUsers.$inferSelect,
): Promise<{ secret: string; recoveryCodes: string[] }> {
  const { secret } = await enrollTotp(admin.id);
  const code = await generate({
    secret,
    epoch: Math.floor(Date.now() / 1000),
  });
  const recoveryCodes = await confirmTotpEnrollment(admin.id, code);
  return { secret, recoveryCodes };
}

async function setFullSession(
  admin: typeof adminUsers.$inferSelect,
): Promise<string> {
  const session = await createSession(admin.id);
  mocks.cookieMap.set(ADMIN_SESSION_COOKIE, session.token);
  return session.token;
}

function getAdminRow(userId: number): typeof adminUsers.$inferSelect {
  const row = getDb()
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.id, userId))
    .get();
  if (!row) throw new Error('admin not found');
  return row;
}

beforeEach(() => {
  resetRateLimits();
});

afterEach(() => {
  resetTestDb();
  resetRateLimits();
  mocks.cookieMap.clear();
  if (originalEnv.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalEnv.APP_URL;
  if (originalEnv.DATABASE_PATH === undefined) {
    delete process.env.DATABASE_PATH;
  } else {
    process.env.DATABASE_PATH = originalEnv.DATABASE_PATH;
  }
  if (originalEnv.SESSION_SECRET === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalEnv.SESSION_SECRET;
  }
  if (originalEnv.ADMIN_MFA_REQUIRED === undefined) {
    delete process.env.ADMIN_MFA_REQUIRED;
  } else {
    process.env.ADMIN_MFA_REQUIRED = originalEnv.ADMIN_MFA_REQUIRED;
  }
});

describe('admin auth server actions', () => {
  it('cannot promote a pending session without TOTP, and valid confirmation rotates the cookie and returns recovery codes', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      let redirectUrl: string | null = null;
      try {
        await authActions.loginPasswordAction(
          {},
          formData({ username: 'admin', password: 'admin-password' }),
        );
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/enroll');
      const pendingToken = mocks.cookieMap.get(ADMIN_SESSION_COOKIE);
      expect(pendingToken).toBeTruthy();
      expect(verifySessionToken(pendingToken)).toMatchObject({
        userId: admin.id,
        pending: true,
      });
      expect(await requireAdmin()).toBeNull();
      expect('finishEnrollmentAction' in authActions).toBe(false);

      const wrong = await authActions.confirmEnrollmentAction(
        {},
        formData({ code: 'not-a-code' }),
      );
      expect(wrong).toEqual({ error: 'Invalid code.' });
      expect(mocks.cookieMap.get(ADMIN_SESSION_COOKIE)).toBe(pendingToken);
      expect(verifySessionToken(pendingToken)).toMatchObject({ pending: true });
      expect(await requireAdmin()).toBeNull();

      const { secret } = await enrollTotp(admin.id);
      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      const result = await authActions.confirmEnrollmentAction(
        {},
        formData({ code }),
      );
      expect(result.error).toBeUndefined();
      expect(result.recoveryCodes).toHaveLength(8);
      const fullToken = mocks.cookieMap.get(ADMIN_SESSION_COOKIE);
      expect(fullToken).toBeTruthy();
      expect(fullToken).not.toBe(pendingToken);
      expect(verifySessionToken(pendingToken)).toBeNull();
      expect(verifySessionToken(fullToken)).toMatchObject({
        userId: admin.id,
        pending: false,
      });
      expect(await requireAdmin()).toEqual({
        userId: admin.id,
        username: 'admin',
      });

      const sessionSet = mocks.cookieStore.set.mock.calls
        .filter(([name]) => name === ADMIN_SESSION_COOKIE)
        .at(-1);
      expect(sessionSet?.[2]).toMatchObject({
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });
      const revealSet = mocks.cookieStore.set.mock.calls.find(
        ([name]) => name === 'admin_enroll_reveal',
      );
      expect(revealSet?.[2]).toMatchObject({
        path: '/admin/enroll',
        httpOnly: false,
      });
    });
  });

  it('signs in with a full session when admin MFA is optional and can enable TOTP later', async () => {
    await withActionTest(async () => {
      process.env.ADMIN_MFA_REQUIRED = 'false';
      const admin = await seedAdmin();
      let redirectUrl: string | null = null;
      try {
        await authActions.loginPasswordAction(
          {},
          formData({ username: 'admin', password: 'admin-password' }),
        );
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin');
      const token = mocks.cookieMap.get(ADMIN_SESSION_COOKIE);
      expect(token).toBeTruthy();
      expect(verifySessionToken(token)).toMatchObject({
        userId: admin.id,
        pending: false,
      });

      const started = await authActions.startTotpReenrollAction(
        {},
        formData({ currentPassword: 'admin-password' }),
      );
      expect(started.secret).toBeTruthy();
      const code = await generate({
        secret: started.secret as string,
        epoch: Math.floor(Date.now() / 1000),
      });
      const confirmed = await authActions.confirmTotpReenrollAction(
        {},
        formData({ code }),
      );
      expect(confirmed.recoveryCodes).toHaveLength(8);
      expect(getAdminRow(admin.id).totpEnabled).toBe(true);
    });
  });

  it('rate limits enrollment confirmation per pending session and IP', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      try {
        await authActions.loginPasswordAction(
          {},
          formData({ username: 'admin', password: 'admin-password' }),
        );
      } catch (error) {
        if (!(error instanceof mocks.RedirectSignal)) throw error;
      }
      const pendingToken = mocks.cookieMap.get(ADMIN_SESSION_COOKIE) as string;
      const { secret } = await enrollTotp(admin.id);
      const validCode = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await authActions.confirmEnrollmentAction(
            {},
            formData({ code: 'not-a-code' }),
          ),
        ).toEqual({ error: 'Invalid code.' });
      }
      expect(
        await authActions.confirmEnrollmentAction(
          {},
          formData({ code: validCode }),
        ),
      ).toEqual({ error: 'Too many attempts. Please try again later.' });
      expect(mocks.cookieMap.get(ADMIN_SESSION_COOKIE)).toBe(pendingToken);
      expect(verifySessionToken(pendingToken)).toMatchObject({ pending: true });
    });
  });

  it('keeps active MFA during re-enrollment, rejects unstarted confirmation, and rate limits re-enroll codes', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      const { secret: activeSecret, recoveryCodes: oldCodes } =
        await enableTotp(admin);
      await setFullSession(admin);

      const unstarted = await authActions.confirmTotpReenrollAction(
        {},
        formData({ code: 'not-a-code' }),
      );
      expect(unstarted).toEqual({ error: 'Invalid code.' });
      expect(getAdminRow(admin.id).totpSecret).toBe(activeSecret);
      resetRateLimits();

      const started = await authActions.startTotpReenrollAction(
        {},
        formData({ currentPassword: 'admin-password' }),
      );
      expect(started.secret).toBeTruthy();
      expect(started.secret).not.toBe(activeSecret);
      const afterStart = getAdminRow(admin.id);
      expect(afterStart.totpEnabled).toBe(true);
      expect(afterStart.totpSecret).toBe(activeSecret);
      expect(afterStart.pendingTotpSecret).toBe(started.secret);

      const pendingSecret = started.secret as string;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await authActions.confirmTotpReenrollAction(
            {},
            formData({ code: 'not-a-code' }),
          ),
        ).toEqual({ error: 'Invalid code.' });
      }
      const pendingCode = await generate({
        secret: pendingSecret,
        epoch: Math.floor(Date.now() / 1000),
      });
      expect(
        await authActions.confirmTotpReenrollAction(
          {},
          formData({ code: pendingCode }),
        ),
      ).toEqual({ error: 'Too many attempts. Please try again later.' });
      const stillPending = getAdminRow(admin.id);
      expect(stillPending.totpSecret).toBe(activeSecret);
      expect(stillPending.pendingTotpSecret).toBe(pendingSecret);

      resetRateLimits();
      const confirmed = await authActions.confirmTotpReenrollAction(
        {},
        formData({ code: pendingCode }),
      );
      expect(confirmed.recoveryCodes).toHaveLength(8);
      const promoted = getAdminRow(admin.id);
      expect(promoted.totpSecret).toBe(pendingSecret);
      expect(promoted.pendingTotpSecret).toBeNull();
      expect(promoted.totpEnabled).toBe(true);
      expect(await verifyAndConsumeRecoveryCode(admin.id, oldCodes[0])).toBe(
        false,
      );
      expect(
        await verifyAndConsumeRecoveryCode(
          admin.id,
          confirmed.recoveryCodes?.[0] as string,
        ),
      ).toBe(true);
    });
  });

  it('rejects a short new password with the policy message', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);

      const result = await authActions.changePasswordAction(
        {},
        formData({
          currentPassword: 'admin-password',
          newPassword: 'short',
          confirmPassword: 'short',
        }),
      );
      expect(result).toEqual({
        error: expect.stringContaining('at least 12'),
      });
      expect(
        await verifyPassword(
          getAdminRow(admin.id).passwordHash,
          'admin-password',
        ),
      ).toBe(true);
    });
  });

  it('rate limits current-password re-auth across password change, re-enroll start, and recovery code regeneration', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      const { recoveryCodes } = await enableTotp(admin);
      const sessionToken = await setFullSession(admin);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await authActions.changePasswordAction(
            {},
            formData({
              currentPassword: 'wrong-password',
              newPassword: 'new-password',
              confirmPassword: 'new-password',
            }),
          ),
        ).toEqual({ error: 'Current password is incorrect.' });
      }
      expect(
        await authActions.changePasswordAction(
          {},
          formData({
            currentPassword: 'admin-password',
            newPassword: 'new-password',
            confirmPassword: 'new-password',
          }),
        ),
      ).toEqual({ error: 'Too many attempts. Please try again later.' });
      expect(
        await verifyPassword(
          getAdminRow(admin.id).passwordHash,
          'admin-password',
        ),
      ).toBe(true);
      expect(verifySessionToken(sessionToken)).not.toBeNull();
      resetRateLimits();

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await authActions.startTotpReenrollAction(
            {},
            formData({ currentPassword: 'wrong-password' }),
          ),
        ).toEqual({ error: 'Current password is incorrect.' });
      }
      expect(
        await authActions.startTotpReenrollAction(
          {},
          formData({ currentPassword: 'admin-password' }),
        ),
      ).toEqual({ error: 'Too many attempts. Please try again later.' });
      expect(getAdminRow(admin.id).pendingTotpSecret).toBeNull();
      resetRateLimits();

      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect(
          await authActions.regenerateRecoveryCodesAction(
            {},
            formData({ currentPassword: 'wrong-password' }),
          ),
        ).toEqual({ error: 'Current password is incorrect.' });
      }
      expect(
        await authActions.regenerateRecoveryCodesAction(
          {},
          formData({ currentPassword: 'admin-password' }),
        ),
      ).toEqual({ error: 'Too many attempts. Please try again later.' });
      expect(
        await verifyAndConsumeRecoveryCode(admin.id, recoveryCodes[0]),
      ).toBe(true);
    });
  });

  it('updates and validates the admin display name', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);

      const ok = await authActions.updateDisplayNameAction(
        {},
        formData({ displayName: '  Morten   Admin  ' }),
      );
      expect(ok).toEqual({ success: 'Display name updated.' });
      expect(getAdminRow(admin.id).displayName).toBe('Morten Admin');
      expect(mocks.revalidatePath).toHaveBeenCalledWith(
        '/(admin)/admin',
        'layout',
      );

      const tooLong = await authActions.updateDisplayNameAction(
        {},
        formData({ displayName: 'a'.repeat(101) }),
      );
      expect(tooLong).toEqual({
        error: 'Display name must be 100 characters or fewer.',
      });
      expect(getAdminRow(admin.id).displayName).toBe('Morten Admin');
    });
  });

  it('uploads, rejects invalid avatars, and removes the admin avatar', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const png = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01,
      ]);

      const upload = new FormData();
      upload.set(
        'avatar',
        new File([png], 'avatar.png', { type: 'image/png' }),
      );
      const ok = await authActions.uploadAvatarAction({}, upload);
      expect(ok).toEqual({ success: 'Avatar updated.' });
      expect(getAdminRow(admin.id).avatarMime).toBe('image/png');
      expect(getAdminRow(admin.id).avatarData).toEqual(Buffer.from(png));

      const empty = new FormData();
      expect(await authActions.uploadAvatarAction({}, empty)).toEqual({
        error: 'Choose an image to upload.',
      });

      const tooLarge = new FormData();
      tooLarge.set(
        'avatar',
        new File([new Uint8Array(MAX_ADMIN_AVATAR_BYTES + 1)], 'big.png', {
          type: 'image/png',
        }),
      );
      expect(await authActions.uploadAvatarAction({}, tooLarge)).toEqual({
        error: 'Avatar must be 2 MB or smaller.',
      });

      const invalid = new FormData();
      invalid.set(
        'avatar',
        new File(['<svg></svg>'], 'avatar.svg', { type: 'image/svg+xml' }),
      );
      expect(await authActions.uploadAvatarAction({}, invalid)).toEqual({
        error: 'Avatar must be a PNG, JPEG, or WebP image.',
      });

      await authActions.removeAvatarAction();
      expect(getAdminRow(admin.id).avatarData).toBeNull();
      expect(getAdminRow(admin.id).avatarMime).toBeNull();
      expect(getAdminRow(admin.id).avatarUpdatedAt).toBeNull();
    });
  });
});
