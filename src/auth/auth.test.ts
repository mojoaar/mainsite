import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { generate } from 'otplib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb, type Db } from '../db/client';
import { adminUsers, profile, recoveryCodes, sessions } from '../db/schema';
import { withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  changePassword,
  confirmTotpEnrollment,
  confirmTotpReenrollment,
  enrollTotp,
  regenerateRecoveryCodes,
} from './account';
import {
  ensureBootstrapAdmin,
  getAdminByUsername,
  type AdminUser,
} from './bootstrap';
import { assertSameOrigin } from './csrf';
import { loginPassword, loginRecoveryCode, loginSecondFactor } from './login';
import { hashPassword, verifyPassword } from './password';
import { clientIpFromHeaders, resetRateLimits } from './rate-limit';
import {
  generateRecoveryCodes,
  verifyAndConsumeRecoveryCode,
} from './recovery-codes';
import {
  ADMIN_SESSION_COOKIE,
  SESSION_TOUCH_INTERVAL_MS,
  createSession,
  peekSessionToken,
  promoteSession,
  revokeAllSessions,
  revokeSession,
  sessionCookieOptions,
  verifySessionToken,
} from './sessions';
import {
  generateTotpSecret,
  totpUri,
  verifyTotpCode,
  verifyTotpForLogin,
} from './totp';

const ENV_KEYS = [
  'APP_URL',
  'ADMIN_BOOTSTRAP_USERNAME',
  'ADMIN_BOOTSTRAP_PASSWORD',
  'ADMIN_MFA_REQUIRED',
] as const;
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  vi.useRealTimers();
  resetRateLimits();
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function withAuthTest<T>(
  fn: (db: Db) => Promise<T> | T,
  env: Record<string, string | undefined> = {},
): Promise<T> {
  return withTestDb(async (db) => {
    process.env.APP_URL = 'http://localhost:3000';
    delete process.env.ADMIN_BOOTSTRAP_USERNAME;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
    delete process.env.ADMIN_MFA_REQUIRED;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetRateLimits();
    return fn(db);
  });
}

let cachedAdminHash: Promise<string> | null = null;
function adminHash(): Promise<string> {
  cachedAdminHash ??= hashPassword('admin-password');
  return cachedAdminHash;
}

async function seedAdmin(
  overrides: Partial<typeof adminUsers.$inferInsert> = {},
): Promise<AdminUser> {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: await adminHash(),
      totpSecret: null,
      totpEnabled: false,
      lastTotpStep: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    })
    .returning()
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row;
}

function getAdminRow(userId: number): AdminUser {
  const row = getDb()
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.id, userId))
    .get();
  if (!row) throw new Error('admin not found');
  return row;
}

function freezeTime(iso = '2026-01-01T00:00:00Z'): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

async function enableTotpFor(
  admin: AdminUser,
): Promise<{ secret: string; recoveryCodes: string[] }> {
  const { secret } = await enrollTotp(admin.id);
  const code = await generate({
    secret,
    epoch: Math.floor(Date.now() / 1000),
  });
  const recoveryCodes = await confirmTotpEnrollment(admin.id, code);
  return { secret, recoveryCodes };
}

function captureError(fn: () => void): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
}

describe('password hashing', () => {
  it('hashes with argon2id and verifies true/false', async () => {
    const hash = await hashPassword('correct horse battery staple');
    expect(hash).not.toBe('correct horse battery staple');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery staple')).toBe(
      true,
    );
    expect(await verifyPassword(hash, 'wrong password')).toBe(false);
    expect(await verifyPassword('not-a-valid-hash', 'anything')).toBe(false);
  });
});

describe('bootstrap admin', () => {
  it('is a no-op when bootstrap env is missing or incomplete', async () => {
    await withAuthTest(async (db) => {
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(0);

      process.env.ADMIN_BOOTSTRAP_USERNAME = 'admin';
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(0);

      delete process.env.ADMIN_BOOTSTRAP_USERNAME;
      process.env.ADMIN_BOOTSTRAP_PASSWORD = 'secret-password';
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(0);

      process.env.ADMIN_BOOTSTRAP_USERNAME = '   ';
      process.env.ADMIN_BOOTSTRAP_PASSWORD = '   ';
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(0);

      process.env.ADMIN_BOOTSTRAP_USERNAME = '';
      process.env.ADMIN_BOOTSTRAP_PASSWORD = '';
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(0);
    });
  });

  it('creates one admin with a hashed password and ignores later env changes', async () => {
    await withAuthTest(async (db) => {
      process.env.ADMIN_BOOTSTRAP_USERNAME = 'admin';
      process.env.ADMIN_BOOTSTRAP_PASSWORD = 'first-password';
      await ensureBootstrapAdmin();

      const admin = getAdminByUsername('admin');
      expect(admin).not.toBeNull();
      expect(admin?.passwordHash).not.toBe('first-password');
      expect(admin?.passwordHash.startsWith('$argon2id$')).toBe(true);
      expect(
        await verifyPassword(admin?.passwordHash ?? '', 'first-password'),
      ).toBe(true);
      expect(admin?.totpEnabled).toBe(false);

      process.env.ADMIN_BOOTSTRAP_USERNAME = 'other-admin';
      process.env.ADMIN_BOOTSTRAP_PASSWORD = 'second-password';
      await ensureBootstrapAdmin();

      const rows = db.select().from(adminUsers).all();
      expect(rows).toHaveLength(1);
      expect(rows[0]?.username).toBe('admin');
      expect(getAdminByUsername('other-admin')).toBeNull();
      expect(await verifyPassword(rows[0].passwordHash, 'first-password')).toBe(
        true,
      );
      expect(
        await verifyPassword(rows[0].passwordHash, 'second-password'),
      ).toBe(false);
    });
  });

  it('rejects an invalid bootstrap password with a non-secret configuration error', async () => {
    await withAuthTest(async (db) => {
      process.env.ADMIN_BOOTSTRAP_USERNAME = 'admin';
      process.env.ADMIN_BOOTSTRAP_PASSWORD = 'short-pass';
      await expect(ensureBootstrapAdmin()).rejects.toThrow(/at least 12/);
      process.env.ADMIN_BOOTSTRAP_PASSWORD = '   ';
      await expect(ensureBootstrapAdmin()).rejects.toThrow(/blank/);
      expect(db.select().from(adminUsers).all()).toHaveLength(0);
    });
  });

  it('accepts a 256-character username and rejects 257 before insertion', async () => {
    await withAuthTest(async (db) => {
      process.env.ADMIN_BOOTSTRAP_PASSWORD = 'secret-password';
      process.env.ADMIN_BOOTSTRAP_USERNAME = 'a'.repeat(257);
      await expect(ensureBootstrapAdmin()).rejects.toThrow(/at most 256/);
      expect(db.select().from(adminUsers).all()).toHaveLength(0);

      process.env.ADMIN_BOOTSTRAP_USERNAME = 'a'.repeat(256);
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(1);
      expect(getAdminByUsername('a'.repeat(256))).not.toBeNull();
    });
  });

  it('starts with empty bootstrap strings and skips creation when an admin exists', async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = '';
    process.env.ADMIN_BOOTSTRAP_PASSWORD = '';
    await withTestDb(async (db) => {
      // getDb() opens before this callback, so getEnv() is exercised with the
      // empty strings; they must not fail startup validation.
      await seedAdmin();
      await ensureBootstrapAdmin();
      expect(db.select().from(adminUsers).all()).toHaveLength(1);
    });
  });
});

describe('TOTP', () => {
  it('generates a secret and otpauth URI with issuer', async () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(secret.length).toBeGreaterThanOrEqual(16);

    const uri = await totpUri('admin', secret, 'Mainsite');
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain('Mainsite');
    expect(uri).toContain(`secret=${secret}`);
  });

  it('enrolls TOTP with profile site name issuer or Mainsite fallback', async () => {
    await withAuthTest(async (db) => {
      const admin = await seedAdmin();
      const enrolled = await enrollTotp(admin.id);
      expect(enrolled.uri).toContain('otpauth://totp/');
      expect(decodeURIComponent(enrolled.uri)).toContain('Mainsite');
      expect(enrolled.qrDataUrl.startsWith('data:image/png;base64,')).toBe(
        true,
      );

      const stored = getAdminRow(admin.id);
      expect(stored.totpSecret).toBe(enrolled.secret);
      expect(stored.totpEnabled).toBe(false);

      db.insert(profile)
        .values({ id: 1, siteName: 'Test Site', handle: 'test', name: 'Test' })
        .run();
      const reEnrolled = await enrollTotp(admin.id);
      expect(decodeURIComponent(reEnrolled.uri)).toContain('Test Site');
    });
  });

  it('verifies the current TOTP once, records the step, and rejects replay and old steps', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const secret = generateTotpSecret();
      getDb()
        .update(adminUsers)
        .set({ totpSecret: secret, totpEnabled: true })
        .where(eq(adminUsers.id, admin.id))
        .run();
      const user = getAdminRow(admin.id);
      const nowSeconds = Math.floor(Date.now() / 1000);
      const currentCode = await generate({ secret, epoch: nowSeconds });
      const previousCode = await generate({
        secret,
        epoch: nowSeconds - 30,
      });
      const twoStepsAgoCode = await generate({
        secret,
        epoch: nowSeconds - 60,
      });

      expect(await verifyTotpForLogin(user, twoStepsAgoCode)).toEqual({
        ok: false,
      });
      expect(await verifyTotpForLogin(user, currentCode)).toEqual({ ok: true });
      expect(getAdminRow(admin.id).lastTotpStep).toBe(
        Math.floor(nowSeconds / 30),
      );

      expect(await verifyTotpForLogin(user, currentCode)).toEqual({
        ok: false,
      });
      expect(await verifyTotpForLogin(user, previousCode)).toEqual({
        ok: false,
      });
    });
  });

  it('accepts TOTP codes within the ±1 time step window and rejects those outside it', async () => {
    freezeTime();
    const secret = generateTotpSecret();
    const nowSeconds = Math.floor(Date.now() / 1000);
    const current = await generate({ secret, epoch: nowSeconds });
    const plusOne = await generate({ secret, epoch: nowSeconds + 30 });
    const minusOne = await generate({ secret, epoch: nowSeconds - 30 });
    const twoAgo = await generate({ secret, epoch: nowSeconds - 60 });
    expect((await verifyTotpCode(secret, current, null)).ok).toBe(true);
    expect((await verifyTotpCode(secret, plusOne, null)).ok).toBe(true);
    expect((await verifyTotpCode(secret, minusOne, null)).ok).toBe(true);
    expect((await verifyTotpCode(secret, twoAgo, null)).ok).toBe(false);
  });

  it('confirms enrollment with 8 hashed single-use recovery codes and rejects bad codes', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret } = await enrollTotp(admin.id);
      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });

      await expect(
        confirmTotpEnrollment(admin.id, 'not-a-code'),
      ).rejects.toMatchObject({ code: 'invalid_code', status: 422 });

      const codes = await confirmTotpEnrollment(admin.id, code);
      expect(codes).toHaveLength(8);
      expect(new Set(codes).size).toBe(8);
      expect(codes.every((value) => typeof value === 'string')).toBe(true);

      const storedAdmin = getAdminRow(admin.id);
      expect(storedAdmin.totpEnabled).toBe(true);
      expect(storedAdmin.lastTotpStep).toBe(Math.floor(Date.now() / 1000 / 30));

      const storedCodes = db
        .select()
        .from(recoveryCodes)
        .where(eq(recoveryCodes.userId, admin.id))
        .all();
      expect(storedCodes).toHaveLength(8);
      for (const plain of codes) {
        expect(storedCodes.some((row) => row.codeHash === plain)).toBe(false);
        expect(storedCodes.some((row) => row.codeHash.includes(plain))).toBe(
          false,
        );
      }

      const [first, second] = codes;
      const normalized = first.toLowerCase().replace('-', ' ');
      expect(await verifyAndConsumeRecoveryCode(admin.id, normalized)).toBe(
        true,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, first)).toBe(false);
      expect(await verifyAndConsumeRecoveryCode(admin.id, 'ZZZZZ-ZZZZZ')).toBe(
        false,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, second)).toBe(true);
    });
  });

  it('rejects a duplicate initial-enrollment confirmation without replacing recovery codes or state', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret, recoveryCodes: firstCodes } = await enableTotpFor(admin);

      // Re-issue the still-valid code after MFA is already enabled.
      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      await expect(confirmTotpEnrollment(admin.id, code)).rejects.toMatchObject(
        {
          code: 'invalid_code',
          status: 422,
        },
      );

      const stored = getAdminRow(admin.id);
      expect(stored.totpEnabled).toBe(true);
      expect(stored.totpSecret).toBe(secret);
      expect(stored.lastTotpStep).toBe(Math.floor(Date.now() / 1000 / 30));

      // The previously issued recovery codes still work and were not replaced.
      expect(await verifyAndConsumeRecoveryCode(admin.id, firstCodes[0])).toBe(
        true,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, firstCodes[1])).toBe(
        true,
      );
      expect(
        db
          .select()
          .from(recoveryCodes)
          .where(eq(recoveryCodes.userId, admin.id))
          .all(),
      ).toHaveLength(8);
    });
  });

  it('re-enrollment replaces prior recovery codes', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const first = await enableTotpFor(admin);

      const { secret } = await enrollTotp(admin.id);
      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      const nextCodes = await confirmTotpEnrollment(admin.id, code);

      expect(getAdminRow(admin.id).totpEnabled).toBe(true);
      const stored = db
        .select()
        .from(recoveryCodes)
        .where(eq(recoveryCodes.userId, admin.id))
        .all();
      expect(stored).toHaveLength(8);
      expect(
        await verifyAndConsumeRecoveryCode(admin.id, first.recoveryCodes[0]),
      ).toBe(false);
      expect(await verifyAndConsumeRecoveryCode(admin.id, nextCodes[0])).toBe(
        true,
      );
    });
  });

  it('keeps the active TOTP secret working when re-enrollment is started or abandoned', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret: activeSecret, recoveryCodes: oldCodes } =
        await enableTotpFor(admin);

      const pending = await enrollTotp(admin.id);
      expect(pending.secret).not.toBe(activeSecret);
      const afterStart = getAdminRow(admin.id);
      expect(afterStart.totpEnabled).toBe(true);
      expect(afterStart.totpSecret).toBe(activeSecret);
      expect(afterStart.pendingTotpSecret).toBe(pending.secret);

      vi.setSystemTime(new Date('2026-01-01T00:00:30Z'));
      const login = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.55',
      );
      expect(login.stage).toBe('totp');
      if (login.stage !== 'totp') throw new Error('expected totp');
      const epoch = Math.floor(Date.now() / 1000);
      const activeCode = await generate({ secret: activeSecret, epoch });
      const pendingCode = await generate({ secret: pending.secret, epoch });

      expect(
        await loginSecondFactor(
          login.pendingToken,
          pendingCode,
          '203.0.113.55',
        ),
      ).toEqual({ ok: false, reason: 'invalid' });
      const loggedIn = await loginSecondFactor(
        login.pendingToken,
        activeCode,
        '203.0.113.55',
      );
      expect(loggedIn.ok).toBe(true);

      const nextCodes = await confirmTotpReenrollment(admin.id, pendingCode);
      expect(nextCodes).toHaveLength(8);
      const promoted = getAdminRow(admin.id);
      expect(promoted.totpSecret).toBe(pending.secret);
      expect(promoted.pendingTotpSecret).toBeNull();
      expect(promoted.totpEnabled).toBe(true);
      expect(await verifyAndConsumeRecoveryCode(admin.id, oldCodes[0])).toBe(
        false,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, nextCodes[0])).toBe(
        true,
      );
    });
  });

  it('requires a pending re-enrollment and rejects invalid codes without changing the active secret', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret: activeSecret } = await enableTotpFor(admin);

      await expect(
        confirmTotpReenrollment(admin.id, 'not-a-code'),
      ).rejects.toMatchObject({ code: 'invalid_code', status: 422 });
      expect(getAdminRow(admin.id).totpSecret).toBe(activeSecret);

      const pending = await enrollTotp(admin.id);
      await expect(
        confirmTotpReenrollment(admin.id, 'not-a-code'),
      ).rejects.toMatchObject({ code: 'invalid_code', status: 422 });
      const row = getAdminRow(admin.id);
      expect(row.totpSecret).toBe(activeSecret);
      expect(row.pendingTotpSecret).toBe(pending.secret);
      expect(row.totpEnabled).toBe(true);
    });
  });
});

describe('recovery codes', () => {
  it('generates 8 human-readable plain codes with separate hashes', async () => {
    await withAuthTest(async () => {
      const { plain, hashes } = await generateRecoveryCodes();
      expect(plain).toHaveLength(8);
      expect(hashes).toHaveLength(8);
      expect(new Set(plain).size).toBe(8);
      plain.forEach((code, index) => {
        expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
        const normalized = code.replace(/-/g, '');
        expect(normalized).toHaveLength(12);
        expect(normalized).toMatch(/^[A-Z0-9]{12}$/);
        const plainSha256 = createHash('sha256')
          .update(normalized)
          .digest('hex');
        expect(hashes[index]).not.toBe(code);
        expect(hashes[index]).not.toContain(normalized);
        expect(hashes[index]).not.toBe(plainSha256);
        expect(hashes[index].startsWith('hmac-v1:')).toBe(true);
      });
    });
  });

  it('consumes a stored legacy SHA-256 recovery code once', async () => {
    await withAuthTest(async (db) => {
      const admin = await seedAdmin();
      const legacyCode = 'ABCDE-FGHJK';
      const legacyHash = createHash('sha256')
        .update('ABCDEFGHJK')
        .digest('hex');
      db.insert(recoveryCodes)
        .values({ userId: admin.id, codeHash: legacyHash, usedAt: null })
        .run();

      expect(await verifyAndConsumeRecoveryCode(admin.id, legacyCode)).toBe(
        true,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, legacyCode)).toBe(
        false,
      );
      const row = db
        .select()
        .from(recoveryCodes)
        .where(eq(recoveryCodes.userId, admin.id))
        .get();
      expect(row?.usedAt).toBeTruthy();
    });
  });
});

describe('sessions', () => {
  it('stores only hashed tokens and verifies full and pending sessions', async () => {
    await withAuthTest(async (db) => {
      const admin = await seedAdmin();
      const full = await createSession(admin.id);
      expect(full.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      const rows = db.select().from(sessions).all();
      expect(rows).toHaveLength(1);
      expect(rows[0].tokenHash).not.toBe(full.token);
      expect(rows[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(rows[0].pending).toBe(false);

      expect(verifySessionToken(full.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: false,
      });

      const pending = await createSession(admin.id, { pending: true });
      expect(verifySessionToken(pending.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: true,
      });
      expect(verifySessionToken('invalid-token')).toBeNull();
      expect(verifySessionToken(undefined)).toBeNull();
      expect(verifySessionToken(null)).toBeNull();
    });
  });

  it('expires pending sessions after 10 minutes and full sessions after 7 days', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const pending = await createSession(admin.id, { pending: true });
      const full = await createSession(admin.id);
      const now = Date.now();
      expect(Date.parse(pending.expiresAt) - now).toBe(10 * 60 * 1000);
      expect(Date.parse(full.expiresAt) - now).toBe(7 * 24 * 60 * 60 * 1000);

      const pendingRow = db
        .select()
        .from(sessions)
        .all()
        .find((row) => row.pending);
      const fullRow = db
        .select()
        .from(sessions)
        .all()
        .find((row) => !row.pending);
      if (!pendingRow || !fullRow) throw new Error('session rows missing');

      db.update(sessions)
        .set({ expiresAt: new Date(now - 1000).toISOString() })
        .where(eq(sessions.id, fullRow.id))
        .run();
      expect(verifySessionToken(full.token)).toBeNull();
      expect(
        db.select().from(sessions).where(eq(sessions.id, fullRow.id)).get(),
      ).toBeUndefined();

      vi.setSystemTime(new Date(now + 10 * 60 * 1000 + 1));
      expect(verifySessionToken(pending.token)).toBeNull();

      const expiredPending = await createSession(admin.id, { pending: true });
      const expiredRow = db
        .select()
        .from(sessions)
        .all()
        .find((row) => row.pending);
      if (!expiredRow) throw new Error('pending row missing');
      db.update(sessions)
        .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
        .where(eq(sessions.id, expiredRow.id))
        .run();
      await expect(promoteSession(expiredPending.token)).rejects.toMatchObject({
        code: 'invalid_session',
        status: 401,
      });
    });
  });

  it('slides expiry and last seen time on verification', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const created = await createSession(admin.id);
      const initial = db.select().from(sessions).get();
      if (!initial) throw new Error('session missing');
      expect(initial.lastSeenAt).toBe(new Date(Date.now()).toISOString());

      vi.setSystemTime(new Date('2026-01-02T00:00:00Z'));
      expect(verifySessionToken(created.token)?.userId).toBe(admin.id);
      const slid = db.select().from(sessions).get();
      if (!slid) throw new Error('session missing');
      expect(slid.lastSeenAt).toBe(new Date(Date.now()).toISOString());
      expect(Date.parse(slid.expiresAt)).toBeGreaterThan(
        Date.parse(created.expiresAt),
      );
      expect(Date.parse(slid.expiresAt) - Date.now()).toBe(
        7 * 24 * 60 * 60 * 1000,
      );
    });
  });

  it('does not extend pending session expiry on verification while full sessions slide', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const pending = await createSession(admin.id, { pending: true });
      const full = await createSession(admin.id);

      vi.setSystemTime(new Date('2026-01-01T00:05:00Z'));
      expect(verifySessionToken(pending.token)?.pending).toBe(true);
      vi.setSystemTime(new Date('2026-01-01T00:09:00Z'));
      expect(verifySessionToken(pending.token)?.pending).toBe(true);
      expect(verifySessionToken(full.token)?.pending).toBe(false);

      const rows = db.select().from(sessions).all();
      const pendingRow = rows.find((row) => row.pending);
      const fullRow = rows.find((row) => !row.pending);
      if (!pendingRow || !fullRow) throw new Error('session rows missing');
      expect(pendingRow.expiresAt).toBe(pending.expiresAt);
      expect(pendingRow.lastSeenAt).toBe(
        new Date('2026-01-01T00:00:00Z').toISOString(),
      );
      expect(Date.parse(fullRow.expiresAt)).toBe(
        Date.parse('2026-01-01T00:09:00Z') + 7 * 24 * 60 * 60 * 1000,
      );

      vi.setSystemTime(new Date('2026-01-01T00:10:01Z'));
      expect(verifySessionToken(pending.token)).toBeNull();
    });
  });

  it('slides full sessions at most once per touch interval and peeks without writes', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      expect(SESSION_TOUCH_INTERVAL_MS).toBe(60_000);
      const admin = await seedAdmin();
      const created = await createSession(admin.id);
      const initial = db.select().from(sessions).get();
      if (!initial) throw new Error('session missing');

      expect(verifySessionToken(created.token)?.userId).toBe(admin.id);
      let row = db.select().from(sessions).get();
      expect(row?.expiresAt).toBe(initial.expiresAt);
      expect(row?.lastSeenAt).toBe(initial.lastSeenAt);

      vi.setSystemTime(new Date('2026-01-01T00:00:59Z'));
      expect(verifySessionToken(created.token)?.userId).toBe(admin.id);
      row = db.select().from(sessions).get();
      expect(row?.expiresAt).toBe(initial.expiresAt);
      expect(row?.lastSeenAt).toBe(initial.lastSeenAt);

      vi.setSystemTime(new Date('2026-01-01T00:01:01Z'));
      expect(peekSessionToken(created.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: false,
      });
      row = db.select().from(sessions).get();
      expect(row?.expiresAt).toBe(initial.expiresAt);
      expect(row?.lastSeenAt).toBe(initial.lastSeenAt);

      expect(verifySessionToken(created.token)?.userId).toBe(admin.id);
      row = db.select().from(sessions).get();
      expect(row?.lastSeenAt).toBe(
        new Date('2026-01-01T00:01:01Z').toISOString(),
      );
      expect(Date.parse(row?.expiresAt ?? '')).toBe(
        Date.parse('2026-01-01T00:01:01Z') + 7 * 24 * 60 * 60 * 1000,
      );

      db.update(sessions)
        .set({ lastSeenAt: 'not-a-date' })
        .where(eq(sessions.id, initial.id))
        .run();
      vi.setSystemTime(new Date('2026-01-01T00:01:02Z'));
      expect(verifySessionToken(created.token)?.userId).toBe(admin.id);
      row = db.select().from(sessions).get();
      expect(row?.lastSeenAt).toBe(
        new Date('2026-01-01T00:01:02Z').toISOString(),
      );
      expect(Date.parse(row?.expiresAt ?? '')).toBe(
        Date.parse('2026-01-01T00:01:02Z') + 7 * 24 * 60 * 60 * 1000,
      );
    });
  });

  it('never touches pending sessions even past the touch interval', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const pending = await createSession(admin.id, { pending: true });
      vi.setSystemTime(new Date('2026-01-01T00:01:01Z'));
      expect(verifySessionToken(pending.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: true,
      });
      const row = db.select().from(sessions).get();
      expect(row?.expiresAt).toBe(pending.expiresAt);
      expect(row?.lastSeenAt).toBe(
        new Date('2026-01-01T00:00:00Z').toISOString(),
      );
    });
  });

  it('peeks expired sessions without writing or deleting', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const created = await createSession(admin.id);
      const row = db.select().from(sessions).get();
      if (!row) throw new Error('session missing');
      db.update(sessions)
        .set({ expiresAt: new Date(Date.now() - 1000).toISOString() })
        .where(eq(sessions.id, row.id))
        .run();

      expect(peekSessionToken(created.token)).toBeNull();
      expect(peekSessionToken(null)).toBeNull();
      expect(peekSessionToken(undefined)).toBeNull();
      expect(
        db.select().from(sessions).where(eq(sessions.id, row.id)).get(),
      ).toBeDefined();

      expect(verifySessionToken(created.token)).toBeNull();
      expect(
        db.select().from(sessions).where(eq(sessions.id, row.id)).get(),
      ).toBeUndefined();
    });
  });

  it('revokes single/all sessions and promotes pending sessions with token rotation', async () => {
    await withAuthTest(async () => {
      const admin = await seedAdmin();
      const first = await createSession(admin.id);
      const second = await createSession(admin.id);

      revokeSession(first.token);
      expect(verifySessionToken(first.token)).toBeNull();
      expect(verifySessionToken(second.token)).not.toBeNull();

      revokeAllSessions(admin.id);
      expect(verifySessionToken(second.token)).toBeNull();

      const pending = await createSession(admin.id, { pending: true });
      const promoted = await promoteSession(pending.token);
      expect(promoted.token).not.toBe(pending.token);
      expect(verifySessionToken(pending.token)).toBeNull();
      expect(verifySessionToken(promoted.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: false,
      });

      await expect(promoteSession(promoted.token)).rejects.toMatchObject({
        code: 'invalid_session',
        status: 401,
      });
      await expect(promoteSession('not-a-token')).rejects.toMatchObject({
        code: 'invalid_session',
        status: 401,
      });
    });
  });

  it('returns secure session cookie options for https APP_URL only', async () => {
    expect(ADMIN_SESSION_COOKIE).toBe('admin_session');
    await withAuthTest(async () => {
      expect(sessionCookieOptions()).toMatchObject({
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });
      expect(sessionCookieOptions(600)).toMatchObject({ maxAge: 600 });
    });
    await withAuthTest(
      async () => {
        expect(sessionCookieOptions().secure).toBe(true);
      },
      { APP_URL: 'https://example.test' },
    );
  });
});

describe('client IP and rate limits', () => {
  it('extracts the client IP from right-most trusted proxy hops only', () => {
    const headers = new Headers({
      'x-forwarded-for': '1.1.1.1, 203.0.113.9',
    });
    expect(clientIpFromHeaders(headers, 1)).toBe('203.0.113.9');
    expect(clientIpFromHeaders(headers, 2)).toBe('1.1.1.1');
    expect(clientIpFromHeaders(headers, 0)).toBe('unknown');
    expect(clientIpFromHeaders(headers, 3)).toBe('unknown');
    expect(clientIpFromHeaders(new Headers(), 1)).toBe('unknown');
    expect(
      clientIpFromHeaders(
        new Headers({ 'x-forwarded-for': ' 198.51.100.7 , 203.0.113.9 ' }),
        2,
      ),
    ).toBe('198.51.100.7');
  });

  it('documents the in-process fixed-window limitation', () => {
    const source = readFileSync(
      path.join(process.cwd(), 'src/auth/rate-limit.ts'),
      'utf8',
    );
    expect(source).toContain(
      'shortcut: in-process fixed window, resets on restart; move to SQLite if multi-instance',
    );
  });

  it('rate limits failed password logins per username', async () => {
    await withAuthTest(async () => {
      await seedAdmin();
      for (let i = 0; i < 5; i += 1) {
        const result = await loginPassword(
          'admin',
          'wrong-password',
          `198.51.100.${i + 1}`,
        );
        expect(result.stage).toBe('invalid');
      }
      const limited = await loginPassword(
        'admin',
        'admin-password',
        '198.51.100.99',
      );
      expect(limited).toEqual({ stage: 'rate_limited' });
    });
  });

  it('rate limits failed password logins per client IP and resets after the window', async () => {
    await withAuthTest(async () => {
      freezeTime();
      for (let i = 0; i < 10; i += 1) {
        const result = await loginPassword(
          `user-${i}`,
          'wrong-password',
          '203.0.113.50',
        );
        expect(result.stage).toBe('invalid');
      }
      expect(
        await loginPassword('another-user', 'wrong-password', '203.0.113.50'),
      ).toEqual({ stage: 'rate_limited' });

      vi.setSystemTime(new Date('2026-01-01T00:15:01Z'));
      expect(
        await loginPassword('another-user', 'wrong-password', '203.0.113.50'),
      ).toEqual({ stage: 'invalid' });
    });
  });
});

describe('CSRF origin check', () => {
  it('accepts matching Origin and rejects missing, cookie-only, or foreign origins', async () => {
    await withAuthTest(async () => {
      expect(() =>
        assertSameOrigin(new Headers({ origin: 'http://localhost:3000' })),
      ).not.toThrow();

      const invalidHeaders = [
        new Headers(),
        new Headers({ cookie: `${ADMIN_SESSION_COOKIE}=token` }),
        new Headers({ origin: 'http://evil.test' }),
        new Headers({ origin: 'http://localhost:3000.evil.test' }),
        new Headers({ origin: 'not a url' }),
      ];
      for (const headers of invalidHeaders) {
        const error = captureError(() => assertSameOrigin(headers));
        expect(error).toBeInstanceOf(AppError);
        expect(error).toMatchObject({
          code: 'csrf_failed',
          status: 403,
          message: 'Invalid origin',
        });
      }
    });

    await withAuthTest(
      async () => {
        expect(() =>
          assertSameOrigin(new Headers({ origin: 'https://example.test' })),
        ).not.toThrow();
        const error = captureError(() =>
          assertSameOrigin(new Headers({ origin: 'http://example.test' })),
        );
        expect(error).toMatchObject({ code: 'csrf_failed', status: 403 });
      },
      { APP_URL: 'https://example.test/admin/login' },
    );
  });
});

describe('login flow', () => {
  it('returns generic invalid for bad credentials and reports enroll/totp stage', async () => {
    await withAuthTest(async (db) => {
      const admin = await seedAdmin();

      expect(
        await loginPassword('missing', 'admin-password', '203.0.113.1'),
      ).toEqual({ stage: 'invalid' });
      expect(
        await loginPassword('admin', 'wrong-password', '203.0.113.2'),
      ).toEqual({ stage: 'invalid' });

      const enroll = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.3',
      );
      expect(enroll.stage).toBe('enroll');
      if (enroll.stage !== 'enroll') throw new Error('expected enroll');
      expect(verifySessionToken(enroll.pendingToken)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: true,
      });

      db.update(adminUsers)
        .set({ totpEnabled: true, totpSecret: generateTotpSecret() })
        .where(eq(adminUsers.id, admin.id))
        .run();
      const totp = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.4',
      );
      expect(totp.stage).toBe('totp');
      if (totp.stage !== 'totp') throw new Error('expected totp');
      expect(verifySessionToken(totp.pendingToken)?.pending).toBe(true);
    });
  });

  it('creates a full session on password login when admin MFA is optional', async () => {
    await withAuthTest(
      async (db) => {
        const admin = await seedAdmin();
        const login = await loginPassword(
          'admin',
          'admin-password',
          '203.0.113.5',
        );
        expect(login.stage).toBe('complete');
        if (login.stage !== 'complete') throw new Error('expected complete');
        expect(verifySessionToken(login.token)).toEqual({
          userId: admin.id,
          username: 'admin',
          pending: false,
        });
        expect(login.expiresAt).toBeTruthy();
        expect(db.select().from(sessions).all()).toHaveLength(1);
        expect(db.select().from(sessions).all()[0]?.pending).toBe(false);

        db.update(adminUsers)
          .set({ totpEnabled: true, totpSecret: generateTotpSecret() })
          .where(eq(adminUsers.id, admin.id))
          .run();
        const enrolled = await loginPassword(
          'admin',
          'admin-password',
          '203.0.113.6',
        );
        expect(enrolled.stage).toBe('totp');
        if (enrolled.stage !== 'totp') throw new Error('expected totp');
        expect(verifySessionToken(enrolled.pendingToken)?.pending).toBe(true);
        expect('token' in enrolled).toBe(false);
      },
      { ADMIN_MFA_REQUIRED: 'false' },
    );
  });

  it('promotes a pending session after TOTP and invalidates the old pending token', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret } = await enableTotpFor(admin);

      vi.setSystemTime(new Date('2026-01-01T00:00:30Z'));
      const login = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.10',
      );
      expect(login.stage).toBe('totp');
      if (login.stage !== 'totp') throw new Error('expected totp');
      const pendingToken = login.pendingToken;

      expect(
        await loginSecondFactor(pendingToken, 'not-a-code', '203.0.113.10'),
      ).toEqual({ ok: false, reason: 'invalid' });

      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      const result = await loginSecondFactor(
        pendingToken,
        code,
        '203.0.113.10',
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(result.token).not.toBe(pendingToken);
      expect(verifySessionToken(pendingToken)).toBeNull();
      expect(verifySessionToken(result.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: false,
      });
      expect(result.expiresAt).toBeTruthy();

      expect(
        await loginSecondFactor(pendingToken, code, '203.0.113.10'),
      ).toEqual({ ok: false, reason: 'invalid' });
    });
  });

  it('logs in with a single-use recovery code and rotates the pending session', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const { recoveryCodes: codes } = await enableTotpFor(admin);

      const login = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.20',
      );
      expect(login.stage).toBe('totp');
      if (login.stage !== 'totp') throw new Error('expected totp');

      const result = await loginRecoveryCode(
        login.pendingToken,
        codes[0].toLowerCase().replace('-', ' '),
        '203.0.113.20',
      );
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('expected ok');
      expect(verifySessionToken(login.pendingToken)).toBeNull();
      expect(verifySessionToken(result.token)).toEqual({
        userId: admin.id,
        username: 'admin',
        pending: false,
      });

      const secondLogin = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.21',
      );
      expect(secondLogin.stage).toBe('totp');
      if (secondLogin.stage !== 'totp') throw new Error('expected totp');
      expect(
        await loginRecoveryCode(
          secondLogin.pendingToken,
          codes[0],
          '203.0.113.21',
        ),
      ).toEqual({ ok: false, reason: 'invalid' });
    });
  });

  it('rejects usernames longer than 256 characters without creating a session', async () => {
    await withAuthTest(async (db) => {
      await seedAdmin();
      const oversized = 'a'.repeat(257);
      expect(
        await loginPassword(oversized, 'admin-password', '203.0.113.25'),
      ).toEqual({ stage: 'invalid' });
      expect(db.select().from(sessions).all()).toHaveLength(0);
    });
  });

  it('rejects invalid pending tokens for second factor and recovery login', async () => {
    await withAuthTest(async () => {
      expect(
        await loginSecondFactor('bogus', '123456', '203.0.113.30'),
      ).toEqual({ ok: false, reason: 'invalid' });
      expect(
        await loginRecoveryCode('bogus', 'AAAAA-BBBBB', '203.0.113.30'),
      ).toEqual({ ok: false, reason: 'invalid' });
    });
  });

  it('rate limits repeated failed second-factor attempts', async () => {
    await withAuthTest(async () => {
      freezeTime();
      const admin = await seedAdmin();
      const { secret } = await enableTotpFor(admin);

      vi.setSystemTime(new Date('2026-01-01T00:00:30Z'));
      const login = await loginPassword(
        'admin',
        'admin-password',
        '203.0.113.40',
      );
      expect(login.stage).toBe('totp');
      if (login.stage !== 'totp') throw new Error('expected totp');

      for (let i = 0; i < 5; i += 1) {
        expect(
          await loginSecondFactor(
            login.pendingToken,
            'not-a-code',
            '203.0.113.40',
          ),
        ).toEqual({ ok: false, reason: 'invalid' });
      }
      const code = await generate({
        secret,
        epoch: Math.floor(Date.now() / 1000),
      });
      expect(
        await loginSecondFactor(login.pendingToken, code, '203.0.113.40'),
      ).toEqual({ ok: false, reason: 'rate_limited' });
    });
  });
});

describe('account management', () => {
  it('changes password after verifying current and revokes all sessions', async () => {
    await withAuthTest(async () => {
      const admin = await seedAdmin();
      const session = await createSession(admin.id);

      await expect(
        changePassword(admin.id, 'wrong-current', 'newpass'),
      ).rejects.toMatchObject({
        code: 'invalid_credentials',
        status: 401,
      });
      expect(verifySessionToken(session.token)).not.toBeNull();

      await expect(
        changePassword(admin.id, 'admin-password', '   '),
      ).rejects.toMatchObject({ code: 'validation_error', status: 422 });
      await expect(
        changePassword(admin.id, 'admin-password', 'short'),
      ).rejects.toMatchObject({
        code: 'validation_error',
        status: 422,
        message: expect.stringContaining('at least 12'),
      });

      await changePassword(admin.id, 'admin-password', 'new-password');
      const updated = getAdminRow(admin.id);
      expect(await verifyPassword(updated.passwordHash, 'admin-password')).toBe(
        false,
      );
      expect(await verifyPassword(updated.passwordHash, 'new-password')).toBe(
        true,
      );
      expect(verifySessionToken(session.token)).toBeNull();
    });
  });

  it('regenerates recovery codes replacing the old set', async () => {
    await withAuthTest(async (db) => {
      freezeTime();
      const admin = await seedAdmin();
      const { recoveryCodes: oldCodes } = await enableTotpFor(admin);

      const fresh = await regenerateRecoveryCodes(admin.id);
      expect(fresh).toHaveLength(8);
      expect(new Set(fresh).size).toBe(8);
      expect(await verifyAndConsumeRecoveryCode(admin.id, oldCodes[0])).toBe(
        false,
      );
      expect(await verifyAndConsumeRecoveryCode(admin.id, fresh[0])).toBe(true);

      const rows = db
        .select()
        .from(recoveryCodes)
        .where(eq(recoveryCodes.userId, admin.id))
        .all();
      expect(rows).toHaveLength(8);
    });
  });
});
