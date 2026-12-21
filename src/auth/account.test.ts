import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { adminUsers } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  MAX_ADMIN_AVATAR_BYTES,
  MAX_DISPLAY_NAME_LENGTH,
  clearAdminAvatar,
  detectAvatarMime,
  getAdminAccount,
  getAdminAvatar,
  setAdminAvatar,
  updateAdminDisplayName,
} from './account';
import { createSession, peekSessionToken } from './sessions';

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

afterEach(() => {
  resetTestDb();
});

function seedAdmin(username = 'admin'): number {
  const now = new Date().toISOString();
  const row = getDb()
    .insert(adminUsers)
    .values({
      username,
      passwordHash: 'hash',
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: adminUsers.id })
    .get();
  if (!row) throw new Error('failed to seed admin');
  return row.id;
}

async function withAccountTest<T>(fn: () => Promise<T> | T): Promise<T> {
  return withTestDb(() => fn());
}

describe('admin account profile', () => {
  it('returns the username fallback and a null avatar timestamp', async () => {
    await withAccountTest(() => {
      const id = seedAdmin();
      expect(getAdminAccount(id)).toEqual({
        username: 'admin',
        displayName: 'admin',
        avatarUpdatedAt: null,
      });
      expect(getAdminAccount(999)).toBeNull();
    });
  });

  it('updates a trimmed compressed display name without revoking sessions', async () => {
    await withAccountTest(async () => {
      const id = seedAdmin();
      const session = await createSession(id);
      expect(updateAdminDisplayName(id, '  Jane   Admin  ')).toBe('Jane Admin');
      expect(getAdminAccount(id)?.displayName).toBe('Jane Admin');
      expect(peekSessionToken(session.token)).not.toBeNull();

      expect(updateAdminDisplayName(id, '   ')).toBe('admin');
      expect(getAdminAccount(id)?.displayName).toBe('admin');
      const row = getDb()
        .select({ displayName: adminUsers.displayName })
        .from(adminUsers)
        .where(eq(adminUsers.id, id))
        .get();
      expect(row?.displayName).toBeNull();
    });
  });

  it('accepts the maximum display name length and rejects longer values', async () => {
    await withAccountTest(() => {
      const id = seedAdmin();
      const max = 'a'.repeat(MAX_DISPLAY_NAME_LENGTH);
      expect(updateAdminDisplayName(id, max)).toBe(max);
      try {
        updateAdminDisplayName(id, `${max}a`);
        throw new Error('expected validation error');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect(error).toMatchObject({ code: 'validation_error', status: 422 });
      }
    });
  });

  it('detects PNG, JPEG, and WebP signatures only', () => {
    expect(detectAvatarMime(PNG_BYTES)).toBe('image/png');
    expect(detectAvatarMime(JPEG_BYTES)).toBe('image/jpeg');
    expect(detectAvatarMime(WEBP_BYTES)).toBe('image/webp');
    expect(
      detectAvatarMime(new Uint8Array([0x3c, 0x73, 0x76, 0x67])),
    ).toBeNull();
    expect(detectAvatarMime(new Uint8Array())).toBeNull();
  });

  it('stores, serves, and clears avatar data without revoking sessions', async () => {
    await withAccountTest(async () => {
      const id = seedAdmin();
      const session = await createSession(id);
      expect(getAdminAvatar(id)).toBeNull();

      const saved = setAdminAvatar(id, PNG_BYTES);
      expect(saved.mime).toBe('image/png');
      expect(saved.updatedAt).toBeTruthy();
      expect(getAdminAvatar(id)).toEqual({
        data: Buffer.from(PNG_BYTES),
        mime: 'image/png',
      });
      expect(getAdminAccount(id)?.avatarUpdatedAt).toBe(saved.updatedAt);
      expect(peekSessionToken(session.token)).not.toBeNull();

      setAdminAvatar(id, WEBP_BYTES);
      expect(getAdminAvatar(id)?.mime).toBe('image/webp');

      clearAdminAvatar(id);
      expect(getAdminAvatar(id)).toBeNull();
      expect(getAdminAccount(id)?.avatarUpdatedAt).toBeNull();
    });
  });

  it('rejects empty, oversized, and non-image avatars without writing', async () => {
    await withAccountTest(() => {
      const id = seedAdmin();
      for (const [data, message] of [
        [new Uint8Array(), 'Choose an image to upload.'],
        [
          new Uint8Array(MAX_ADMIN_AVATAR_BYTES + 1),
          'Avatar must be 2 MB or smaller.',
        ],
        [
          new Uint8Array([0x3c, 0x73, 0x76, 0x67]),
          'Avatar must be a PNG, JPEG, or WebP image.',
        ],
      ] as const) {
        try {
          setAdminAvatar(id, data);
          throw new Error('expected validation error');
        } catch (error) {
          expect(error).toBeInstanceOf(AppError);
          expect(error).toMatchObject({
            code: 'validation_error',
            status: 422,
            message,
          });
        }
      }
      expect(getAdminAvatar(id)).toBeNull();
    });
  });

  it('throws not_found for unknown admins', async () => {
    await withAccountTest(() => {
      expect(() => updateAdminDisplayName(999, 'Name')).toThrowError(AppError);
      expect(() => setAdminAvatar(999, PNG_BYTES)).toThrowError(AppError);
      expect(() => clearAdminAvatar(999)).toThrowError(AppError);
    });
  });
});
