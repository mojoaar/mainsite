import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../../auth/sessions';
import { getDb } from '../../../../db/client';
import {
  adminUsers,
  profile,
  profileTranslations,
} from '../../../../db/schema';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import { createAsset } from '../../../../services/media';
import {
  getAdminProfile,
  getPublicProfile,
} from '../../../../services/profile';
import {
  listProjectsAdmin,
  createProject,
} from '../../../../services/projects';
import { listRevisions } from '../../../../services/revision-log';
import {
  getExperienceAdmin,
  listExperienceAdmin,
} from '../../../../services/experience';
import { getSkillAdmin, listSkillsAdmin } from '../../../../services/skills';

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
import * as revisionActions from './revisions';

const PNG = await sharp({
  create: {
    width: 16,
    height: 12,
    channels: 4,
    background: { r: 20, g: 120, b: 220, alpha: 1 },
  },
})
  .png()
  .toBuffer();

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

function experienceForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    company: 'Sample company',
    startDate: '2020-01-01',
    endDate: '2022-12-31',
    published: 'true',
    'translations.en.role': 'Developer',
    'translations.da.role': 'Udvikler',
    'translations.en.description': 'English description',
    'translations.da.description': 'Dansk beskrivelse',
    ...overrides,
  });
}

function skillForm(overrides: Record<string, string> = {}): FormData {
  return formData({
    name: 'TypeScript',
    published: 'true',
    'translations.da.label': 'Dansk label',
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

  it('saves blank site settings on an empty database and creates the profile row', async () => {
    await withActionTest(async () => {
      expect(getDb().select().from(profile).all()).toHaveLength(0);
      await signIn();
      const result = await actions.updateSiteSettingsAction(
        { ok: false },
        formData({
          siteName: 'Mainsite',
          name: 'Site Owner',
          handle: 'admin',
          designDirection: 'original',
          'translations.en.metaDescription': '',
          'translations.da.metaDescription': '',
        }),
      );
      expect(result).toEqual({ ok: true });
      expect(getDb().select().from(profile).all()).toHaveLength(1);
      const saved = getAdminProfile();
      expect(saved.siteName).toBe('Mainsite');
      expect(saved.name).toBe('Site Owner');
      expect(saved.translations.en.metaDescription).toBeNull();
      expect(saved.translations.da.metaDescription).toBeNull();
    });
  });

  it('saves blank optional profile copy on an empty database with null translations', async () => {
    await withActionTest(async () => {
      expect(getDb().select().from(profile).all()).toHaveLength(0);
      await signIn();
      const blankFields = {
        'translations.en.tagline': '',
        'translations.en.intro': '',
        'translations.en.about': '',
        'translations.en.bio': '',
        'translations.en.location': '',
        'translations.en.footer': '',
        'translations.da.tagline': '',
        'translations.da.intro': '',
        'translations.da.about': '',
        'translations.da.bio': '',
        'translations.da.location': '',
        'translations.da.footer': '',
      };
      const result = await actions.updateProfileAction(
        { ok: false },
        profileForm(blankFields),
      );
      expect(result).toEqual({ ok: true });
      expect(getDb().select().from(profile).all()).toHaveLength(1);
      const expected = {
        tagline: null,
        intro: null,
        about: null,
        bio: null,
        metaDescription: null,
        location: null,
        footer: null,
      };
      const saved = getAdminProfile();
      expect(saved.translations.en).toEqual(expected);
      expect(saved.translations.da).toEqual(expected);
      expect(getPublicProfile('en').tagline).toBe('');
    });
  });

  it('still requires site identity fields when saving site settings', async () => {
    await withActionTest(async () => {
      await signIn();
      const result = await actions.updateSiteSettingsAction(
        { ok: false },
        formData({
          siteName: '',
          name: 'Site Owner',
          handle: 'admin',
          designDirection: 'original',
          'translations.en.metaDescription': '',
          'translations.da.metaDescription': '',
        }),
      );
      expect(result.ok).toBe(false);
      expect(result.error).toBe('This field is required.');
      expect(result.fieldErrors).toEqual({
        siteName: 'This field is required.',
      });
    });
  });

  it('preserves an explicitly submitted empty enabledSections selection on validation failure', async () => {
    await withActionTest(async () => {
      await signIn();
      const data = formData({
        siteName: '',
        name: 'Site Owner',
        handle: 'admin',
        designDirection: 'original',
        'translations.en.metaDescription': '',
        'translations.da.metaDescription': '',
      });
      data.append('enabledSections', '');
      const result = await actions.updateSiteSettingsAction(
        { ok: false },
        data,
      );
      expect(result.ok).toBe(false);
      expect(result.fieldErrors).toEqual({
        siteName: 'This field is required.',
      });
      expect(result.values?.enabledSections).toBe('[]');
      expect(JSON.parse(result.values?.enabledSections ?? 'null')).toEqual([]);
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

  it('preserves submitted values on validation failure for form repopulation', async () => {
    await withActionTest(async () => {
      await signIn();
      const result = await actions.createProjectAction(
        { ok: false },
        projectForm({ url: 'javascript:alert(1)' }),
      );
      expect(result.ok).toBe(false);
      expect(result.values).toMatchObject({
        slug: 'sample-project',
        name: 'Sample project',
        url: 'javascript:alert(1)',
        published: 'true',
        'translations.en.description': 'English description',
        'translations.da.description': 'Dansk beskrivelse',
      });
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

  it('parses coverAssetId from the project form and rejects a missing asset', async () => {
    await withActionTest(async () => {
      await signIn();
      const asset = await createAsset({
        filename: 'cover.png',
        data: PNG,
        altEn: 'Cover',
      });
      const created = await actions
        .createProjectAction(
          { ok: false },
          projectForm({ coverAssetId: String(asset.id) }),
        )
        .catch((error: unknown) => {
          if (error instanceof mocks.RedirectSignal) return null;
          throw error;
        });
      expect(created).toBeNull();
      expect(listProjectsAdmin()[0].coverAssetId).toBe(asset.id);

      const missing = await actions.createProjectAction(
        { ok: false },
        projectForm({ slug: 'missing-cover', coverAssetId: '999999' }),
      );
      expect(missing.ok).toBe(false);
      expect(missing.error).toBe('Cover asset not found');
      expect(listProjectsAdmin()).toHaveLength(1);

      await actions.updateProjectAction(
        { ok: false },
        projectForm({
          id: String(listProjectsAdmin()[0].id),
          coverAssetId: '',
        }),
      );
      expect(listProjectsAdmin()[0].coverAssetId).toBeNull();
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

  it('creates, validates, updates, reorders, and deletes experience through actions', async () => {
    await withActionTest(async () => {
      const adminId = await signIn();
      const invalid = await actions.createExperienceAction(
        { ok: false },
        experienceForm({ endDate: '2019-01-01' }),
      );
      expect(invalid.ok).toBe(false);
      expect(invalid.error).toBe('End date must not be before start date.');
      expect(invalid.fieldErrors).toEqual({
        endDate: 'End date must not be before start date.',
      });
      expect(listRevisions({ entityType: 'experience' })).toHaveLength(0);

      let redirectUrl: string | null = null;
      try {
        await actions.createExperienceAction({ ok: false }, experienceForm());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/experience');
      const created = getExperienceAdmin(1);
      expect(created).toMatchObject({
        company: 'Sample company',
        startDate: '2020-01-01',
        endDate: '2022-12-31',
        translations: { en: 'Developer', da: 'Udvikler' },
        descriptionTranslations: {
          en: 'English description',
          da: 'Dansk beskrivelse',
        },
        description: 'English description',
      });
      expect(
        listRevisions({ entityType: 'experience', entityId: 1 })[0],
      ).toMatchObject({ actorType: 'session', actorId: String(adminId) });

      const updated = await actions.updateExperienceAction(
        { ok: false },
        experienceForm({
          id: '1',
          company: 'Updated company',
          endDate: '',
        }),
      );
      expect(updated).toEqual({ ok: true });
      expect(getExperienceAdmin(1)).toMatchObject({
        company: 'Updated company',
        endDate: null,
      });

      try {
        await actions.createExperienceAction(
          { ok: false },
          experienceForm({ company: 'Second company' }),
        );
      } catch (error) {
        if (!(error instanceof mocks.RedirectSignal)) throw error;
      }
      const reordered = await actions.reorderExperienceAction(
        { ok: false },
        formData({ id: '2', direction: 'up' }),
      );
      expect(reordered).toEqual({ ok: true });
      expect(listExperienceAdmin().map((item) => item.id)).toEqual([2, 1]);

      const deleted = await actions.deleteExperienceAction(
        { ok: false },
        formData({ id: '1' }),
      );
      expect(deleted).toEqual({ ok: true });
      expect(getExperienceAdmin(1)).toBeNull();
      const missing = await actions.updateExperienceAction(
        { ok: false },
        experienceForm({ id: '999' }),
      );
      expect(missing).toMatchObject({
        ok: false,
        error: 'Experience not found',
      });
      const paths = mocks.revalidatePath.mock.calls.map(([path]) => path);
      expect(paths).toEqual(
        expect.arrayContaining(['/', '/da', '/me', '/(admin)/admin']),
      );
    });
  });

  it('creates, updates, reorders, and deletes skills through actions', async () => {
    await withActionTest(async () => {
      const adminId = await signIn();
      const emptyName = await actions.createSkillAction(
        { ok: false },
        skillForm({ name: '' }),
      );
      expect(emptyName.ok).toBe(false);
      expect(emptyName.error).toBe('This field is required.');

      let redirectUrl: string | null = null;
      try {
        await actions.createSkillAction({ ok: false }, skillForm());
      } catch (error) {
        if (error instanceof mocks.RedirectSignal) redirectUrl = error.url;
        else throw error;
      }
      expect(redirectUrl).toBe('/admin/skills');
      expect(getSkillAdmin(1)).toMatchObject({
        name: 'TypeScript',
        translations: { en: null, da: 'Dansk label' },
      });
      expect(
        listRevisions({ entityType: 'skill', entityId: 1 })[0],
      ).toMatchObject({ actorType: 'session', actorId: String(adminId) });

      const updated = await actions.updateSkillAction(
        { ok: false },
        skillForm({
          id: '1',
          name: 'TypeScript 5',
          'translations.da.label': '',
        }),
      );
      expect(updated).toEqual({ ok: true });
      expect(getSkillAdmin(1)).toMatchObject({
        name: 'TypeScript 5',
        translations: { en: null, da: null },
      });

      try {
        await actions.createSkillAction(
          { ok: false },
          skillForm({ name: 'Second skill' }),
        );
      } catch (error) {
        if (!(error instanceof mocks.RedirectSignal)) throw error;
      }
      const reordered = await actions.reorderSkillAction(
        { ok: false },
        formData({ id: '2', direction: 'up' }),
      );
      expect(reordered).toEqual({ ok: true });
      expect(listSkillsAdmin().map((skill) => skill.id)).toEqual([2, 1]);

      const deleted = await actions.deleteSkillAction(
        { ok: false },
        formData({ id: '1' }),
      );
      expect(deleted).toEqual({ ok: true });
      expect(getSkillAdmin(1)).toBeNull();
      const missing = await actions.deleteSkillAction(
        { ok: false },
        formData({ id: '999' }),
      );
      expect(missing).toMatchObject({ ok: false, error: 'Skill not found' });
    });
  });

  it('manages the English skill label override with empty falling back to name', async () => {
    await withActionTest(async () => {
      await signIn();
      try {
        await actions.createSkillAction(
          { ok: false },
          skillForm({ 'translations.en.label': 'TS Override' }),
        );
      } catch (error) {
        if (!(error instanceof mocks.RedirectSignal)) throw error;
      }
      expect(getSkillAdmin(1)).toMatchObject({
        name: 'TypeScript',
        translations: { en: 'TS Override', da: 'Dansk label' },
      });

      const cleared = await actions.updateSkillAction(
        { ok: false },
        skillForm({
          id: '1',
          'translations.en.label': '',
          'translations.da.label': 'Dansk label',
        }),
      );
      expect(cleared).toEqual({ ok: true });
      expect(getSkillAdmin(1)?.translations).toEqual({
        en: null,
        da: 'Dansk label',
      });
    });
  });

  it('restores revisions through the action with auth, friendly errors, and revalidation', async () => {
    await withActionTest(async () => {
      seedProfile();
      await signIn();
      const updated = await actions.updateProfileAction(
        { ok: false },
        profileForm({ 'translations.en.tagline': 'New tagline' }),
      );
      expect(updated).toEqual({ ok: true });
      const revision = listRevisions({ entityType: 'profile', entityId: 1 })[0];
      const restored = await revisionActions.restoreRevisionAction(
        formData({ id: String(revision.id) }),
      );
      expect(restored).toEqual({ ok: true });
      expect(getAdminProfile().translations.en.tagline).toBe('Old EN tagline');
      const paths = mocks.revalidatePath.mock.calls.map(([path]) => path);
      expect(paths).toEqual(
        expect.arrayContaining([
          '/',
          '/da',
          '/me',
          '/admin/revisions',
          '/admin/projects',
          '/admin/experience',
          '/admin/skills',
          '/admin/profile',
          '/admin/site',
        ]),
      );

      const missing = await revisionActions.restoreRevisionAction(
        formData({ id: '999999' }),
      );
      expect(missing).toEqual({ ok: false, error: 'Revision not found.' });
      const badId = await revisionActions.restoreRevisionAction(
        formData({ id: 'not-a-number' }),
      );
      expect(badId).toEqual({ ok: false, error: 'Revision not found.' });
    });
  });
});
