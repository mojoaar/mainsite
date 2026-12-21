import { afterEach, describe, expect, it, vi } from 'vitest';
import { renewAdminSessionCookie } from './auth/session-renewal';
import { ADMIN_SESSION_COOKIE, createSession } from './auth/sessions';
import { getDb } from './db/client';
import { adminUsers, sessions } from './db/schema';
import { resetTestDb, withTestDb } from './db/test-db';

afterEach(() => {
  vi.useRealTimers();
  resetTestDb();
});

async function seedAdmin(): Promise<number> {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: 'not-used',
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: adminUsers.id })
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row.id;
}

describe('renewAdminSessionCookie', () => {
  it('renews a full admin session cookie with a fresh 7-day Max-Age', async () => {
    await withTestDb(async () => {
      const userId = await seedAdmin();
      const session = await createSession(userId);

      const renewal = renewAdminSessionCookie('/admin', session.token);
      expect(renewal).not.toBeNull();
      expect(renewal?.name).toBe(ADMIN_SESSION_COOKIE);
      expect(renewal?.value).toBe(session.token);
      expect(renewal?.options).toMatchObject({
        httpOnly: true,
        sameSite: 'lax',
        secure: false,
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });
    });
  });

  it('does not renew pending MFA session cookies', async () => {
    await withTestDb(async () => {
      const userId = await seedAdmin();
      const pending = await createSession(userId, { pending: true });

      expect(renewAdminSessionCookie('/admin', pending.token)).toBeNull();
    });
  });

  it('does not renew for non-admin paths or missing tokens', async () => {
    await withTestDb(async () => {
      const userId = await seedAdmin();
      const session = await createSession(userId);

      expect(renewAdminSessionCookie('/', session.token)).toBeNull();
      expect(renewAdminSessionCookie('/me', session.token)).toBeNull();
      expect(renewAdminSessionCookie('/admin', undefined)).toBeNull();
    });
  });

  it('does not renew for an invalid token', async () => {
    await withTestDb(async () => {
      expect(renewAdminSessionCookie('/admin', 'not-a-token')).toBeNull();
    });
  });

  it('renews a full session cookie without writing session timestamps', async () => {
    await withTestDb(async (db) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      const userId = await seedAdmin();
      const session = await createSession(userId);
      const initial = db.select().from(sessions).get();
      if (!initial) throw new Error('session missing');

      vi.setSystemTime(new Date('2026-01-01T00:01:01Z'));
      const renewal = renewAdminSessionCookie('/admin', session.token);
      expect(renewal).not.toBeNull();
      const row = db.select().from(sessions).get();
      expect(row?.expiresAt).toBe(initial.expiresAt);
      expect(row?.lastSeenAt).toBe(initial.lastSeenAt);
    });
  });
});
