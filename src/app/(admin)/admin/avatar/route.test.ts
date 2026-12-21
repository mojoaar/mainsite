import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAdminAvatar } from '../../../../auth/account';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import { adminUsers } from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';

const mocks = vi.hoisted(() => ({ token: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        mocks.token && name === ADMIN_SESSION_COOKIE
          ? { name, value: mocks.token }
          : undefined,
    }),
}));

import { GET } from './route';

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02,
]);

afterEach(() => {
  resetTestDb();
  mocks.token = undefined;
});

function seedAdmin(): number {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: 'hash',
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: adminUsers.id })
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row.id;
}

describe('admin avatar route', () => {
  it('rejects missing and pending sessions', async () => {
    await withTestDb(async () => {
      const id = seedAdmin();
      setAdminAvatar(id, PNG_BYTES);
      expect((await GET()).status).toBe(401);

      const pending = await createSession(id, { pending: true });
      mocks.token = pending.token;
      expect((await GET()).status).toBe(401);
    });
  });

  it('returns 404 without an avatar and serves the stored bytes to a full session', async () => {
    await withTestDb(async () => {
      const id = seedAdmin();
      const session = await createSession(id);
      mocks.token = session.token;
      expect((await GET()).status).toBe(404);

      setAdminAvatar(id, PNG_BYTES);
      const response = await GET();
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG_BYTES);
    });
  });
});
