import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_SESSION_COOKIE,
  createSession,
} from '../../../../../../auth/sessions';
import { getDb } from '../../../../../../db/client';
import { adminUsers } from '../../../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../../../db/test-db';
import { resolveBackupDir } from '../../../../../../services/backups';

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

const FILENAME = 'mainsite-20261221-123456.sqlite';
const BYTES = new Uint8Array([0x53, 0x51, 0x4c, 0x69, 0x74, 0x65]);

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

function writeBackup(filename: string, bytes: Uint8Array = BYTES): void {
  const dir = resolveBackupDir();
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, filename), bytes);
}

describe('admin backup download route', () => {
  it('rejects missing and pending sessions', async () => {
    await withTestDb(async () => {
      const id = seedAdmin();
      writeBackup(FILENAME);
      expect(
        (
          await GET(new Request('http://localhost:3000'), {
            params: Promise.resolve({ filename: FILENAME }),
          })
        ).status,
      ).toBe(401);

      const pending = await createSession(id, { pending: true });
      mocks.token = pending.token;
      expect(
        (
          await GET(new Request('http://localhost:3000'), {
            params: Promise.resolve({ filename: FILENAME }),
          })
        ).status,
      ).toBe(401);
    });
  });

  it('returns 404 for an invalid filename and a missing file', async () => {
    await withTestDb(async () => {
      const id = seedAdmin();
      const session = await createSession(id);
      mocks.token = session.token;

      const traversal = await GET(new Request('http://localhost:3000'), {
        params: Promise.resolve({ filename: '../../etc/passwd' }),
      });
      expect(traversal.status).toBe(404);

      const missing = await GET(new Request('http://localhost:3000'), {
        params: Promise.resolve({ filename: FILENAME }),
      });
      expect(missing.status).toBe(404);
    });
  });

  it('serves the stored backup bytes with sqlite headers to a full session', async () => {
    await withTestDb(async () => {
      const id = seedAdmin();
      const session = await createSession(id);
      mocks.token = session.token;
      writeBackup(FILENAME);

      const response = await GET(new Request('http://localhost:3000'), {
        params: Promise.resolve({ filename: FILENAME }),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(
        'application/vnd.sqlite3',
      );
      expect(response.headers.get('content-disposition')).toBe(
        `attachment; filename="${FILENAME}"`,
      );
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
    });
  });
});
