import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import {
  adminUsers,
  profile,
  profileTranslations,
} from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import { getAdminProfile } from '../../../../services/profile';
import {
  listProjectsAdmin,
  createProject,
} from '../../../../services/projects';
import { listRevisions } from '../../../../services/revision-log';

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

import * as actions from './content';

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

function profileForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    'translations.en.tagline': 'EN tagline',
    'translations.en.intro': 'EN intro',
    'translations.en.about': 'EN about',
    'translations.en.bio': 'EN bio',
    'translations.en.location': 'Denmark',
    'translations.en.footer': 'EN footer',
    'translations.da.tagline': 'DA tagline',
    'translations.da.intro': '',
    'translations.da.about': '',
    'translations.da.bio': 'DA bio',
    'translations.da.location': '',
    'translations.da.footer': '',
    ...overrides,
  });
}

function projectForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    slug: 'sample-project',
    name: 'Sample project',
    visibility: 'public',
    url: 'https://example.com/sample',
    repoUrl: '',
    published: 'true',
    'translations.en.description': 'English description',
    'translations.da.description': 'Dansk beskrivelse',
    ...overrides,
  });
}

function seedProfile() {
  const db = getDb();
  db.insert(profile)
    .values({
      id: 1,
      siteName: 'example.test',
      handle: 'tester',
      name: 'Test Person',
      dob: '1980-08-13',
      avatarPath: null,
      faviconPath: null,
      sourceRepoUrl: null,
      enabledSections: ['home', 'projects', 'about', 'experience', 'skills'],
      designDirection: 'original',
      searchConsoleVerification: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    .run();
  db.insert(profileTranslations)
    .values([
      {
        profileId: 1,
        locale: 'en',
        tagline: 'Old EN tagline',
        intro: 'Old EN intro',
        about: 'Old EN about',
        bio: 'Old EN bio',
        metaDescription: 'Old EN meta',
        location: 'Denmark',
        footer: 'Old EN footer',
      },
      {
        profileId: 1,
        locale: 'da',
        tagline: 'Old DA tagline',
        intro: null,
        about: null,
        bio: 'Old DA bio',
        metaDescription: null,
        location: null,
        footer: null,
      },
    ])
    .run();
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
  if (!admin) throw new Error('failed to seed admin');
  const session = await createSession(admin.id);
  mocks.cookieMap.set(ADMIN_SESSION_COOKIE, session.token);
  return admin.id;
}

async function withActionTest<T>(fn: () => Promise<T> | T): Promise<T> {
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

afterEach(() => {
  resetTestDb();
});

describe('admin content server actions', () => {
  it('checks origin, then redirects unauthenticated callers to login', async () => {
    await withActionTest(async () => {
      mocks.headers.mockReset();
      mocks.headers.mockResolvedValue(new Headers());
      await expect(
        actions.updateProfileAction({ ok: false }, new FormData()),
      ).rejects.toMatchObject({ code: 'csrf_failed' });

      mocks.headers.mockResolvedValue(
        new Headers({ origin: 'http://localhost:3000' }),
      );
      await expect(
        actions.updateProfileAction({ ok: false }, new FormData()),
      ).rejects.toMatchObject({ url: '/admin/login' });
    });
  });

  it('updates profile with the session actor and revalidates public paths', async () => {
    await withActionTest(async () => {
      seedProfile();
      const adminId = await signIn();
      const result = await actions.updateProfileAction(
        { ok: false },
        profileForm(),
      );
      expect(result).toEqual({ ok: true });
      const updated = getAdminProfile();
      expect(updated.translations.en.tagline).toBe('EN tagline');
      expect(updated.translations.da.bio).toBe('DA bio');
      expect(updated.translations.da.intro).toBeNull();
      const revisions = listRevisions({ entityType: 'profile', entityId: 1 });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]).toMatchObject({
        actorType: 'session',
        actorId: String(adminId),
      });
      const paths = mocks.revalidatePath.mock.calls.map(([path]) => path);
      expect(paths).toEqual(
        expect.arrayContaining(['/', '/da', '/me', '/(admin)/admin']),
      );
    });
  });

  it('returns field errors for empty required EN text without writing', async () => {
    await withActionTest(async () => {
      seedProfile();
      await signIn();
      const result = await actions.updateProfileAction(
        { ok: false },
        profileForm({ 'translations.en.tagline': '' }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe('This field is required.');
      expect(result.fieldErrors).toEqual({
        'translations.en.tagline': 'This field is required.',
      });
      expect(getAdminProfile().translations.en.tagline).toBe('Old EN tagline');
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
    });
  });

  it('rejects a javascript URL when creating a project and saves nothing', async () => {
    await withActionTest(async () => {
      await signIn();
      const result = await actions.createProjectAction(
        { ok: false },
        projectForm({ url: 'javascript:alert(1)' }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe('URL must use http or https');
      expect(result.fieldErrors?.url).toBe('URL must use http or https');
      expect(listProjectsAdmin()).toHaveLength(0);
    });
  });

  it('creates a project with the session actor, revalidates, and redirects to the list', async () => {
    await withActionTest(async () => {
      const adminId = await signIn();
      let redirectUrl: string | null = null;
      try {
        await actions.createProjectAction({ ok: false }, projectForm());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/projects');
      const projects = listProjectsAdmin();
      expect(projects).toHaveLength(1);
      expect(projects[0]).toMatchObject({
        slug: 'sample-project',
        url: 'https://example.com/sample',
        translations: { en: 'English description', da: 'Dansk beskrivelse' },
      });
      const revisions = listRevisions({
        entityType: 'project',
        entityId: projects[0].id,
      });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]).toMatchObject({
        actorType: 'session',
        actorId: String(adminId),
      });
      const paths = mocks.revalidatePath.mock.calls.map(([path]) => path);
      expect(paths).toEqual(
        expect.arrayContaining(['/', '/da', '/me', '/(admin)/admin']),
      );
    });
  });

  it('reorders and deletes projects through the service with error state for bad ids', async () => {
    await withActionTest(async () => {
      await signIn();
      const first = createProject(
        {
          slug: 'first',
          name: 'First',
          visibility: 'public',
          published: true,
          translations: { en: { description: 'First' } },
        },
        { type: 'session', id: '1' },
      );
      const second = createProject(
        {
          slug: 'second',
          name: 'Second',
          visibility: 'public',
          published: true,
          translations: { en: { description: 'Second' } },
        },
        { type: 'session', id: '1' },
      );
      const reordered = await actions.reorderProjectAction(
        { ok: false },
        formData({ id: String(first.id), direction: 'down' }),
      );
      expect(reordered).toEqual({ ok: true });
      expect(listProjectsAdmin().map((project) => project.id)).toEqual([
        second.id,
        first.id,
      ]);

      const bad = await actions.reorderProjectAction(
        { ok: false },
        formData({ id: '9999', direction: 'up' }),
      );
      expect(bad).toEqual({ ok: false, error: 'Project not found.' });

      const deleted = await actions.deleteProjectAction(
        { ok: false },
        formData({ id: String(first.id) }),
      );
      expect(deleted).toEqual({ ok: true });
      expect(listProjectsAdmin().map((project) => project.id)).toEqual([
        second.id,
      ]);
    });
  });

  it('returns an AppError field mapping without throwing for update conflict', async () => {
    await withActionTest(async () => {
      await signIn();
      const first = createProject(
        {
          slug: 'taken',
          name: 'Taken',
          visibility: 'public',
          published: true,
          translations: { en: { description: 'Taken' } },
        },
        { type: 'session', id: '1' },
      );
      const second = createProject(
        {
          slug: 'other',
          name: 'Other',
          visibility: 'public',
          published: true,
          translations: { en: { description: 'Other' } },
        },
        { type: 'session', id: '1' },
      );
      const result = await actions.updateProjectAction(
        { ok: false },
        projectForm({ id: String(second.id), slug: 'taken' }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe('Project slug already exists');
      expect(first.id).not.toBe(second.id);
    });
  });
});
