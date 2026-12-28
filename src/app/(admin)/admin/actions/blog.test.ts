import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import { adminUsers } from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import { getPostAdmin, listPostsAdmin } from '../../../../services/posts';
import * as blogActions from './blog';

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

function postForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    slug: 'new-post',
    coverAssetId: '',
    tags: 'News, TypeScript',
    shareOnPublish: 'true',
    publishedAt: '',
    'translations.en.title': 'Hello world',
    'translations.en.excerpt': 'Short excerpt',
    'translations.en.body': '# Heading\n\nBody text',
    'translations.da.title': 'Hej verden',
    'translations.da.excerpt': 'Kort uddrag',
    'translations.da.body': '# Overskrift\n\nTekst',
    ...overrides,
  });
}

async function signIn(): Promise<number> {
  const now = new Date().toISOString();
  const admin = getDb()
    .insert(adminUsers)
    .values({
      username: 'admin',
      passwordHash: 'unused-hash',
      totpEnabled: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  if (!admin) throw new Error('Admin insert failed');
  const session = await createSession(admin.id);
  mocks.cookieMap.set(ADMIN_SESSION_COOKIE, session.token);
  return admin.id;
}

function withActionTest<T>(fn: () => Promise<T> | T): Promise<T> {
  return withTestDb(async () => {
    process.env.APP_URL = 'http://localhost:3000';
    mocks.cookieMap.clear();
    mocks.headers.mockReset();
    mocks.headers.mockResolvedValue(
      new Headers({ origin: 'http://localhost:3000' }),
    );
    mocks.redirect.mockClear();
    mocks.revalidatePath.mockClear();
    return fn();
  });
}

beforeEach(() => {
  mocks.headers.mockReset();
  mocks.redirect.mockClear();
  mocks.revalidatePath.mockClear();
});

afterEach(() => resetTestDb());

describe('blog admin actions', () => {
  it('rejects a cross-origin request before doing anything', async () => {
    await withActionTest(async () => {
      await signIn();
      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'https://evil.example' }),
      );
      await expect(
        blogActions.createPostAction({ ok: false }, postForm()),
      ).rejects.toThrow(/Invalid origin/);
      expect(listPostsAdmin()).toHaveLength(0);
    });
  });

  it('redirects unauthenticated requests to login', async () => {
    await withActionTest(async () => {
      await expect(
        blogActions.createPostAction({ ok: false }, postForm()),
      ).rejects.toMatchObject({ url: '/admin/login' });
    });
  });

  it('creates a draft post, parses fields, and redirects to the list', async () => {
    await withActionTest(async () => {
      await signIn();
      await expect(
        blogActions.createPostAction({ ok: false }, postForm()),
      ).rejects.toMatchObject({ url: '/admin/blog' });

      const posts = listPostsAdmin();
      expect(posts).toHaveLength(1);
      const post = posts[0];
      expect(post?.slug).toBe('new-post');
      expect(post?.title).toBe('Hello world');
      expect(post?.tags).toEqual(['News', 'TypeScript']);
      expect(post?.shareOnPublish).toBe(true);
      expect(post?.publishedAt).toBeNull();
      expect(post?.translations.da.title).toBe('Hej verden');
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/blog');
      expect(mocks.revalidatePath).toHaveBeenCalledWith('/blog');
    });
  });

  it('converts datetime-local to UTC and lets publishNow override it', async () => {
    await withActionTest(async () => {
      await signIn();
      await expect(
        blogActions.createPostAction(
          { ok: false },
          postForm({ publishedAt: '2026-02-03T04:05' }),
        ),
      ).rejects.toMatchObject({ url: '/admin/blog' });
      expect(listPostsAdmin()[0]?.publishedAt).toBe('2026-02-03T04:05:00.000Z');

      await expect(
        blogActions.createPostAction(
          { ok: false },
          postForm({
            slug: 'publish-now',
            publishedAt: '2099-01-01T00:00',
            publishNow: 'true',
          }),
        ),
      ).rejects.toMatchObject({ url: '/admin/blog' });
      const nowPost = listPostsAdmin().find(
        (post) => post.slug === 'publish-now',
      );
      expect(nowPost?.publishedAt).not.toBeNull();
      expect(Date.parse(nowPost?.publishedAt ?? '')).toBeLessThan(
        Date.parse('2099-01-01T00:00:00.000Z'),
      );
    });
  });

  it('returns validation errors and preserves submitted values', async () => {
    await withActionTest(async () => {
      await signIn();
      const result = await blogActions.createPostAction(
        { ok: false },
        postForm({
          slug: 'invalid-post',
          'translations.en.title': '',
          coverAssetId: '99999',
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.fieldErrors?.['translations.en.title']).toBeTruthy();
      expect(result.values?.slug).toBe('invalid-post');
      expect(listPostsAdmin()).toHaveLength(0);
    });
  });

  it('updates and deletes existing posts', async () => {
    await withActionTest(async () => {
      await signIn();
      await expect(
        blogActions.createPostAction({ ok: false }, postForm()),
      ).rejects.toMatchObject({ url: '/admin/blog' });
      const created = listPostsAdmin()[0];
      expect(created).toBeDefined();

      const updated = await blogActions.updatePostAction(
        { ok: false },
        postForm({
          id: String(created?.id),
          slug: 'renamed-post',
          'translations.en.title': 'Updated title',
        }),
      );
      expect(updated).toEqual({ ok: true });
      const afterUpdate = getPostAdmin(created?.id ?? 0);
      expect(afterUpdate?.slug).toBe('renamed-post');
      expect(afterUpdate?.title).toBe('Updated title');

      const deleted = await blogActions.deletePostAction(
        { ok: false },
        formData({ id: String(created?.id) }),
      );
      expect(deleted).toEqual({ ok: true });
      expect(getPostAdmin(created?.id ?? 0)).toBeNull();
    });
  });
});
