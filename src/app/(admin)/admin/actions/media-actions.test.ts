import { afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import { adminUsers } from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import { AppError } from '../../../../lib/errors';
import { MAX_MEDIA_BYTES } from '../../../../services/limits';
import type { MediaAssetView } from '../../../../services/types';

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
    createAsset: vi.fn(),
    updateAssetAlt: vi.fn(),
    deleteAsset: vi.fn(),
    deleteUnusedAssets: vi.fn(),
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
vi.mock('../../../../services/media', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../services/media')>();
  return {
    ...actual,
    createAsset: mocks.createAsset,
    updateAssetAlt: mocks.updateAssetAlt,
    deleteAsset: mocks.deleteAsset,
    deleteUnusedAssets: mocks.deleteUnusedAssets,
  };
});

import * as mediaActions from './media';

const originalEnv = {
  APP_URL: process.env.APP_URL,
  DATABASE_PATH: process.env.DATABASE_PATH,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

function mediaForm(entries: Record<string, string | File>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    data.set(key, value);
  }
  return data;
}

function assetView(overrides: Partial<MediaAssetView> = {}): MediaAssetView {
  return {
    id: 7,
    filename: 'team.png',
    slug: 'team-a1b2c3',
    url: '/media/team-a1b2c3.png',
    thumbUrl: '/media/team-a1b2c3.png?v=thumb',
    coverUrl: '/media/team-a1b2c3.png?v=cover',
    mime: 'image/png',
    sizeBytes: PNG_BYTES.length,
    sha256: 'abc123',
    altEn: 'Team photo',
    altDa: 'Teamfoto',
    createdAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    ...overrides,
  };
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
    mocks.createAsset.mockReset();
    mocks.updateAssetAlt.mockReset();
    mocks.deleteAsset.mockReset();
    mocks.deleteUnusedAssets.mockReset();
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

describe('admin media server actions', () => {
  it('rejects a cross-origin request', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'https://evil.example' }),
      );
      await expect(
        mediaActions.uploadMediaAction({}, new FormData()),
      ).rejects.toMatchObject({ code: 'csrf_failed' });
      expect(mocks.createAsset).not.toHaveBeenCalled();
    });
  });

  it('redirects to login without an admin session', async () => {
    await withActionTest(async () => {
      let redirectUrl: string | null = null;
      try {
        await mediaActions.uploadMediaAction({}, new FormData());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/login');
      expect(mocks.createAsset).not.toHaveBeenCalled();
    });
  });

  it('requires a chosen file', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const noEntry = await mediaActions.uploadMediaAction({}, mediaForm({}));
      expect(noEntry.error).toBeTruthy();
      const emptyFile = await mediaActions.uploadMediaAction(
        {},
        mediaForm({ asset: new File([], 'team.png', { type: 'image/png' }) }),
      );
      expect(emptyFile.error).toMatch(/choose an image/i);
      expect(mocks.createAsset).not.toHaveBeenCalled();
    });
  });

  it('rejects an oversize file before reading it', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const result = await mediaActions.uploadMediaAction(
        {},
        mediaForm({
          asset: new File([new Uint8Array(MAX_MEDIA_BYTES + 1)], 'big.png', {
            type: 'image/png',
          }),
        }),
      );
      expect(result.error).toMatch(/5 MB or smaller/i);
      expect(mocks.createAsset).not.toHaveBeenCalled();
    });
  });

  it('uploads an asset and revalidates the media page', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const asset = assetView();
      mocks.createAsset.mockResolvedValue(asset);
      const result = await mediaActions.uploadMediaAction(
        {},
        mediaForm({
          asset: new File([PNG_BYTES], 'team.png', { type: 'image/png' }),
          altEn: 'Team photo',
          altDa: 'Teamfoto',
        }),
      );
      expect(mocks.createAsset).toHaveBeenCalledWith({
        filename: 'team.png',
        data: PNG_BYTES,
        altEn: 'Team photo',
        altDa: 'Teamfoto',
      });
      expect(result).toEqual({
        ok: true,
        message: 'Uploaded /media/team-a1b2c3.png',
        asset,
      });
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/media');
    });
  });

  it('returns a safe error when the service rejects the upload', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.createAsset.mockImplementation(() => {
        throw new AppError(
          'validation_error',
          422,
          'Media must be a PNG, JPEG, or WebP image',
        );
      });
      const result = await mediaActions.uploadMediaAction(
        {},
        mediaForm({ asset: new File(['nope'], 'team.txt') }),
      );
      expect(result).toEqual({
        ok: false,
        error: 'Media must be a PNG, JPEG, or WebP image',
      });

      mocks.createAsset.mockImplementation(() => {
        throw new Error('boom');
      });
      const generic = await mediaActions.uploadMediaAction(
        {},
        mediaForm({ asset: new File([PNG_BYTES], 'team.png') }),
      );
      expect(generic.ok).toBe(false);
      expect(generic.error).toBeTruthy();
      expect(generic.error).not.toContain('boom');
    });
  });

  it('updates alt text and revalidates', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const asset = assetView({
        altEn: 'New EN alt',
        altDa: 'Ny DA alt',
        updatedAt: '2026-12-21T11:00:00.000Z',
      });
      mocks.updateAssetAlt.mockReturnValue(asset);
      const result = await mediaActions.updateMediaAltAction(
        {},
        mediaForm({ id: '7', altEn: 'New EN alt', altDa: 'Ny DA alt' }),
      );
      expect(mocks.updateAssetAlt).toHaveBeenCalledWith(7, {
        altEn: 'New EN alt',
        altDa: 'Ny DA alt',
      });
      expect(result).toEqual({
        ok: true,
        message: 'Alt text updated.',
        asset,
      });
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/media');
    });
  });

  it('returns a safe error when the alt update fails', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const badId = await mediaActions.updateMediaAltAction(
        {},
        mediaForm({ id: 'nope', altEn: 'x', altDa: 'y' }),
      );
      expect(badId.error).toMatch(/Asset not found/i);
      expect(mocks.updateAssetAlt).not.toHaveBeenCalled();

      mocks.updateAssetAlt.mockImplementation(() => {
        throw new AppError(
          'validation_error',
          422,
          'Alt text must be at most 500 characters',
        );
      });
      const tooLong = await mediaActions.updateMediaAltAction(
        {},
        mediaForm({ id: '7', altEn: 'x', altDa: 'y' }),
      );
      expect(tooLong.error).toMatch(/at most 500 characters/i);
    });
  });

  it('deletes an asset and reports in-use conflicts', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);

      mocks.deleteAsset.mockImplementation(() => {
        throw new AppError('asset_in_use', 409, 'Asset is in use');
      });
      const inUse = await mediaActions.deleteMediaAction(
        {},
        mediaForm({ id: '7' }),
      );
      expect(inUse.ok).toBe(false);
      expect(inUse.error).toMatch(/in use/i);

      mocks.deleteAsset.mockImplementation(() => undefined);
      const result = await mediaActions.deleteMediaAction(
        {},
        mediaForm({ id: '7' }),
      );
      expect(mocks.deleteAsset).toHaveBeenCalledWith(7);
      expect(result).toEqual({ ok: true, message: 'Asset deleted.' });
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/media');
    });
  });

  it('returns a safe error when the delete fails', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      const missing = await mediaActions.deleteMediaAction(
        {},
        mediaForm({ id: '0' }),
      );
      expect(missing.error).toMatch(/Asset not found/i);
      expect(mocks.deleteAsset).not.toHaveBeenCalled();

      mocks.deleteAsset.mockImplementation(() => {
        throw new Error('boom');
      });
      const generic = await mediaActions.deleteMediaAction(
        {},
        mediaForm({ id: '7' }),
      );
      expect(generic.ok).toBe(false);
      expect(generic.error).toBeTruthy();
    });
  });

  it('deleteUnusedMediaAction enforces CSRF origin and admin auth', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);
      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'https://evil.example' }),
      );
      await expect(
        mediaActions.deleteUnusedMediaAction({}, new FormData()),
      ).rejects.toMatchObject({ code: 'csrf_failed' });
      expect(mocks.deleteUnusedAssets).not.toHaveBeenCalled();

      mocks.cookieMap.clear();
      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'http://localhost:3000' }),
      );
      let redirectUrl: string | null = null;
      try {
        await mediaActions.deleteUnusedMediaAction({}, new FormData());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/login');
      expect(mocks.deleteUnusedAssets).not.toHaveBeenCalled();
    });
  });

  it('deleteUnusedMediaAction deletes unused assets, revalidates, and maps errors safely', async () => {
    await withActionTest(async () => {
      const admin = await seedAdmin();
      await setFullSession(admin);

      mocks.deleteUnusedAssets.mockReturnValue(1);
      const one = await mediaActions.deleteUnusedMediaAction(
        {},
        new FormData(),
      );
      expect(one).toEqual({ ok: true, message: 'Deleted 1 unused asset.' });
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/media');

      mocks.deleteUnusedAssets.mockReturnValue(3);
      const many = await mediaActions.deleteUnusedMediaAction(
        {},
        new FormData(),
      );
      expect(many).toEqual({ ok: true, message: 'Deleted 3 unused assets.' });

      mocks.deleteUnusedAssets.mockImplementation(() => {
        throw new Error('boom');
      });
      const generic = await mediaActions.deleteUnusedMediaAction(
        {},
        new FormData(),
      );
      expect(generic.ok).toBe(false);
      expect(generic.error).toBeTruthy();
      expect(generic.error).not.toContain('boom');
    });
  });
});
