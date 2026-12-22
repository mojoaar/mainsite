import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import {
  profile,
  profileTranslations,
  projectTranslations,
  socials,
} from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  createExperience,
  deleteExperience,
  getExperience,
  getExperienceAdmin,
  listExperience,
  listExperienceAdmin,
  reorderExperience,
  updateExperience,
} from './experience';
import { createAsset, deleteAsset, updateAssetAlt } from './media';
import { getAdminProfile, updateProfile } from './profile';
import {
  createProject,
  deleteProject,
  getProject,
  getProjectAdmin,
  listProjects,
  listProjectsAdmin,
  reorderProjects,
  updateProject,
} from './projects';
import { listRevisions, recordRevision } from './revision-log';
import { restoreRevision } from './revisions';
import type { ExperienceInput, ProjectInput, SkillInput } from './schemas';
import {
  createSkill,
  deleteSkill,
  getSkill,
  getSkillAdmin,
  listSkills,
  listSkillsAdmin,
  reorderSkills,
  updateSkill,
} from './skills';
import type { Actor } from './types';

const actor: Actor = { type: 'token', id: 'tok_1' };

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

const baseProject: ProjectInput = {
  slug: 'alpha',
  name: 'Alpha',
  url: 'https://example.test/alpha',
  visibility: 'public',
  published: true,
  translations: { en: { description: 'Alpha EN' } },
};

function expectAppError(
  fn: () => unknown,
  code: string,
  status: number,
): AppError {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(AppError);
  const appErr = caught as AppError;
  expect(appErr.code).toBe(code);
  expect(appErr.status).toBe(status);
  return appErr;
}

function seedBaseProfile() {
  const db = getDb();
  db.insert(profile)
    .values({
      id: 1,
      siteName: 'example.test',
      handle: 'tester',
      name: 'Test Person',
      dob: '1980-08-13',
      avatarPath: '/avatar.jpg',
      faviconPath: '/favicon.ico',
      sourceRepoUrl: 'https://github.com/example/site',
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
        tagline: 'EN old',
        intro: 'EN intro',
        about: 'EN about',
        bio: 'EN bio',
        metaDescription: 'EN meta',
        location: 'Denmark',
        footer: 'EN footer',
      },
      {
        profileId: 1,
        locale: 'da',
        tagline: null,
        intro: null,
        about: null,
        bio: null,
        metaDescription: null,
        location: null,
        footer: null,
      },
    ])
    .run();
  db.insert(socials)
    .values([
      { platform: 'github', url: 'https://github.com/example', sortOrder: 0 },
    ])
    .run();
}

afterEach(() => {
  resetTestDb();
});

describe('content services', () => {
  it('hides unpublished projects from public reads but shows them to includeDrafts', async () => {
    await withTestDb(() => {
      const live = createProject(
        { ...baseProject, slug: 'live', name: 'Live' },
        actor,
      );
      const draft = createProject(
        { ...baseProject, slug: 'draft', name: 'Draft', published: false },
        actor,
      );
      expect(listProjects({ locale: 'en' }).map((p) => p.id)).toEqual([
        live.id,
      ]);
      expect(getProject(draft.id, { locale: 'en' })).toBeNull();
      expect(
        listProjects({ locale: 'en', includeDrafts: true }).map((p) => p.id),
      ).toEqual([live.id, draft.id]);
      expect(
        getProject(draft.id, { locale: 'en', includeDrafts: true })?.id,
      ).toBe(draft.id);
      expect(listProjectsAdmin().map((p) => p.id)).toEqual([live.id, draft.id]);
      expect(getProjectAdmin(draft.id)?.published).toBe(false);
    });
  });

  it('forces url null and private visibility for private projects in public view', async () => {
    await withTestDb(() => {
      const created = createProject(baseProject, actor);
      expect(created.url).toBe('https://example.test/alpha');

      const priv = updateProject(
        created.id,
        { visibility: 'private', url: null },
        actor,
      );
      expect(priv.visibility).toBe('private');
      expect(priv.url).toBeNull();
      expect(getProject(created.id, { locale: 'en' })).toMatchObject({
        url: null,
        visibility: 'private',
      });

      updateProject(
        created.id,
        { visibility: 'public', url: 'https://example.test/alpha' },
        actor,
      );
      // merged private state with a stored URL is rejected, not coerced
      expectAppError(
        () => updateProject(created.id, { visibility: 'private' }, actor),
        'validation_error',
        422,
      );
      expect(getProjectAdmin(created.id)).toMatchObject({
        visibility: 'public',
        url: 'https://example.test/alpha',
      });
      expectAppError(
        () =>
          updateProject(
            created.id,
            { visibility: 'private', url: 'https://example.test/alpha' },
            actor,
          ),
        'validation_error',
        422,
      );
      expect(getProjectAdmin(created.id)).toMatchObject({
        visibility: 'public',
        url: 'https://example.test/alpha',
      });
      // already private + non-null URL is rejected
      updateProject(created.id, { visibility: 'private', url: null }, actor);
      expectAppError(
        () =>
          updateProject(created.id, { url: 'https://example.test/new' }, actor),
        'validation_error',
        422,
      );
      expectAppError(
        () =>
          updateProject(
            created.id,
            { visibility: 'private', url: 'https://example.test/new' },
            actor,
          ),
        'validation_error',
        422,
      );
      expect(getProjectAdmin(created.id)).toMatchObject({
        visibility: 'private',
        url: null,
      });
      // defensive empty string normalizes to null and is accepted
      expect(updateProject(created.id, { url: '' }, actor).url).toBeNull();
      updateProject(
        created.id,
        { visibility: 'public', url: 'https://example.test/alpha' },
        actor,
      );
      expectAppError(
        () =>
          createProject(
            {
              ...baseProject,
              slug: 'private-with-url',
              visibility: 'private',
              url: 'https://example.test/private',
            },
            actor,
          ),
        'validation_error',
        422,
      );
      expect(listProjectsAdmin().map((p) => p.slug)).toEqual(['alpha']);
    });
  });

  it('rejects non-http(s) links, bad slugs, and empty EN description', async () => {
    await withTestDb(() => {
      const invalidInputs: ProjectInput[] = [
        { ...baseProject, url: 'javascript:alert(1)' },
        { ...baseProject, repoUrl: 'ftp://example.test/repo' },
        { ...baseProject, slug: 'Bad Slug' },
        { ...baseProject, translations: { en: { description: '   ' } } },
        { ...baseProject, translations: { en: { description: '' } } },
      ];
      for (const invalid of invalidInputs) {
        const err = expectAppError(
          () => createProject(invalid, actor),
          'validation_error',
          422,
        );
        expect(err.details).toBeTruthy();
      }
      expect(listProjectsAdmin()).toHaveLength(0);
      expect(listRevisions({ entityType: 'project' })).toHaveLength(0);

      const trimmed = createProject(
        { ...baseProject, slug: '  trimmed  ', name: '  Trimmed  ' },
        actor,
      );
      expect(trimmed.slug).toBe('trimmed');
      expect(trimmed.name).toBe('Trimmed');

      expectAppError(
        () => createProject({ ...baseProject, slug: 'trimmed' }, actor),
        'conflict',
        409,
      );
    });
  });

  it('maps duplicate project slug updates to conflict 409', async () => {
    await withTestDb(() => {
      createProject({ ...baseProject, slug: 'taken', name: 'Taken' }, actor);
      const other = createProject(
        { ...baseProject, slug: 'other', name: 'Other' },
        actor,
      );
      expectAppError(
        () => updateProject(other.id, { slug: 'taken' }, actor),
        'conflict',
        409,
      );
      expect(getProjectAdmin(other.id)?.slug).toBe('other');
    });
  });

  it('creates, updates, and clears project covers with locale alt fallback', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: 'cover.png',
        data: PNG,
        altEn: 'Cover EN',
      });
      const created = createProject(
        { ...baseProject, coverAssetId: asset.id },
        actor,
      );
      expect(created.coverAssetId).toBe(asset.id);
      expect(getProject(created.id, { locale: 'en' })?.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });
      // DA falls back to EN when the DA alt is missing.
      expect(getProject(created.id, { locale: 'da' })?.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });
      expect(listProjects({ locale: 'en' })[0].coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });

      updateAssetAlt(asset.id, { altDa: 'Cover DA' });
      expect(getProject(created.id, { locale: 'da' })?.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover DA',
      });

      // A cover with no alt text resolves to an empty alt string.
      const bare = await createAsset({ filename: 'bare.png', data: PNG });
      const two = createProject(
        { ...baseProject, slug: 'two', name: 'Two', coverAssetId: bare.id },
        actor,
      );
      expect(getProject(two.id, { locale: 'da' })?.coverImage).toEqual({
        url: bare.coverUrl,
        alt: '',
      });

      // Clearing sets null; omitting the field leaves the cover unchanged.
      const cleared = updateProject(created.id, { coverAssetId: null }, actor);
      expect(cleared.coverAssetId).toBeNull();
      expect(getProject(created.id, { locale: 'en' })?.coverImage).toBeNull();
      updateProject(two.id, { name: 'Two v2' }, actor);
      expect(getProjectAdmin(two.id)?.coverAssetId).toBe(bare.id);

      // Referencing a missing asset is rejected.
      const createErr = expectAppError(
        () =>
          createProject(
            {
              ...baseProject,
              slug: 'missing-cover',
              name: 'Missing Cover',
              coverAssetId: 999_999,
            },
            actor,
          ),
        'validation_error',
        422,
      );
      expect(createErr.message).toBe('Cover asset not found');
      const updateErr = expectAppError(
        () => updateProject(two.id, { coverAssetId: 999_999 }, actor),
        'validation_error',
        422,
      );
      expect(updateErr.message).toBe('Cover asset not found');
      expect(getProjectAdmin(two.id)?.coverAssetId).toBe(bare.id);

      // Media delete is blocked while a project references the cover.
      expectAppError(() => deleteAsset(bare.id), 'asset_in_use', 409);
    });
  });

  it('keeps the cover image for private projects while masking urls', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: 'private.png',
        data: PNG,
        altEn: 'Private cover',
      });
      const priv = createProject(
        {
          ...baseProject,
          slug: 'priv',
          name: 'Priv',
          visibility: 'private',
          url: null,
          coverAssetId: asset.id,
        },
        actor,
      );
      const view = getProject(priv.id, { locale: 'en' });
      expect(view?.url).toBeNull();
      expect(view?.repoUrl).toBeNull();
      expect(view?.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Private cover',
      });
    });
  });

  it('restores a project cover from a snapshot and rejects a missing cover asset', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: 'restore.png',
        data: PNG,
        altEn: 'Restore cover',
      });
      const created = createProject(
        { ...baseProject, coverAssetId: asset.id },
        actor,
      );
      deleteProject(created.id, actor);
      const del = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expect(JSON.parse(del.snapshot).entity.coverAssetId).toBe(asset.id);
      restoreRevision(del.id, actor);
      expect(getProjectAdmin(created.id)?.coverAssetId).toBe(asset.id);
      expect(getProject(created.id, { locale: 'en' })?.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Restore cover',
      });

      recordRevision(
        'project',
        created.id,
        {
          action: 'update',
          entity: {
            ...getProjectAdmin(created.id),
            coverAssetId: 999_999,
          },
        },
        actor,
      );
      const bad = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expectAppError(
        () => restoreRevision(bad.id, actor),
        'invalid_revision',
        422,
      );
      expect(getProjectAdmin(created.id)?.coverAssetId).toBe(asset.id);
    });
  });

  it('rejects experience with endDate before startDate', async () => {
    await withTestDb(() => {
      const baseExperience: ExperienceInput = {
        company: 'Example Co',
        startDate: '2020-06-01',
        published: true,
        translations: { en: { role: 'Engineer' } },
      };
      expectAppError(
        () =>
          createExperience({ ...baseExperience, endDate: '2020-01-01' }, actor),
        'validation_error',
        422,
      );
      expectAppError(
        () =>
          createExperience(
            { ...baseExperience, startDate: '2020-02-31' },
            actor,
          ),
        'validation_error',
        422,
      );
      expectAppError(
        () =>
          createExperience(
            { ...baseExperience, startDate: 'not-a-date' },
            actor,
          ),
        'validation_error',
        422,
      );

      const created = createExperience(
        { ...baseExperience, endDate: null },
        actor,
      );
      expectAppError(
        () => updateExperience(created.id, { endDate: '2020-05-31' }, actor),
        'validation_error',
        422,
      );
      updateExperience(created.id, { endDate: '2021-01-01' }, actor);
      expectAppError(
        () => updateExperience(created.id, { startDate: '2021-06-01' }, actor),
        'validation_error',
        422,
      );
      expectAppError(
        () => updateExperience(created.id, { startDate: '2020-02-31' }, actor),
        'validation_error',
        422,
      );
      expectAppError(
        () => updateExperience(created.id, { endDate: '2021-02-31' }, actor),
        'validation_error',
        422,
      );
      expect(getExperienceAdmin(created.id)).toMatchObject({
        startDate: '2020-06-01',
        endDate: '2021-01-01',
        company: 'Example Co',
      });
      expect(
        updateExperience(created.id, { endDate: '2020-06-01' }, actor).endDate,
      ).toBe('2020-06-01');
      expect(
        updateExperience(created.id, { endDate: null }, actor).endDate,
      ).toBeNull();
    });
  });

  it('creates, updates, deletes projects and falls back to EN description for DA', async () => {
    await withTestDb(() => {
      const created = createProject(
        {
          ...baseProject,
          translations: {
            en: { description: 'Alpha EN' },
            da: { description: 'Alpha DA' },
          },
        },
        actor,
      );
      expect(created.translations).toEqual({
        en: 'Alpha EN',
        da: 'Alpha DA',
      });
      expect(created.createdAt).toBeTruthy();
      expect(created.updatedAt).toBeTruthy();
      expect(getProject(created.id, { locale: 'en' })?.description).toBe(
        'Alpha EN',
      );
      expect(getProject(created.id, { locale: 'da' })?.description).toBe(
        'Alpha DA',
      );
      expect(getProject(created.id, { locale: 'en' })).not.toHaveProperty(
        'translations',
      );

      const updatedEn = updateProject(
        created.id,
        {
          name: 'Alpha Two',
          translations: { en: { description: 'Alpha EN v2' } },
        },
        actor,
      );
      expect(updatedEn.name).toBe('Alpha Two');
      expect(updatedEn.translations).toEqual({
        en: 'Alpha EN v2',
        da: 'Alpha DA',
      });

      updateProject(
        created.id,
        { translations: { da: { description: null } } },
        actor,
      );
      expect(getProjectAdmin(created.id)?.translations).toEqual({
        en: 'Alpha EN v2',
        da: null,
      });
      expect(getProject(created.id, { locale: 'da' })?.description).toBe(
        'Alpha EN v2',
      );

      updateProject(
        created.id,
        { translations: { en: { description: 'Alpha EN v3' } } },
        actor,
      );
      expect(getProject(created.id, { locale: 'da' })?.description).toBe(
        'Alpha EN v3',
      );

      const cleared = updateProject(
        created.id,
        { url: null, repoUrl: null },
        actor,
      );
      expect(cleared.url).toBeNull();
      expect(cleared.repoUrl).toBeNull();

      deleteProject(created.id, actor);
      expect(getProjectAdmin(created.id)).toBeNull();
      expect(getProject(created.id, { locale: 'en' })).toBeNull();
      expect(listProjects({ locale: 'en' })).toHaveLength(0);
      expect(getDb().select().from(projectTranslations).all()).toHaveLength(0);
      expectAppError(() => deleteProject(created.id, actor), 'not_found', 404);
      expectAppError(
        () => updateProject(created.id, { name: 'Ghost' }, actor),
        'not_found',
        404,
      );
    });
  });

  it('reorders projects and rejects a non-permutation id list', async () => {
    await withTestDb(() => {
      const a = createProject({ ...baseProject, slug: 'a', name: 'A' }, actor);
      const b = createProject({ ...baseProject, slug: 'b', name: 'B' }, actor);
      const c = createProject({ ...baseProject, slug: 'c', name: 'C' }, actor);
      expect([a.sortOrder, b.sortOrder, c.sortOrder]).toEqual([0, 1, 2]);

      const reordered = reorderProjects([c.id, b.id, a.id], actor);
      expect(reordered.map((p) => [p.slug, p.sortOrder])).toEqual([
        ['c', 0],
        ['b', 1],
        ['a', 2],
      ]);
      expect(listProjects({ locale: 'en' }).map((p) => p.slug)).toEqual([
        'c',
        'b',
        'a',
      ]);

      const reorderRevs = listRevisions({ entityType: 'project' }).filter(
        (rev) => JSON.parse(rev.snapshot).action === 'reorder',
      );
      expect(reorderRevs).toHaveLength(2);
      expect(new Set(reorderRevs.map((rev) => rev.entityId))).toEqual(
        new Set([a.id, c.id]),
      );
      expect(
        JSON.parse(reorderRevs.find((r) => r.entityId === a.id)!.snapshot)
          .entity.sortOrder,
      ).toBe(0);

      const before = listProjectsAdmin().map((p) => [p.id, p.sortOrder]);
      for (const bad of [
        [1],
        [a.id, a.id, b.id],
        [a.id, b.id, c.id, 999],
        [a.id, b.id],
        [],
      ]) {
        expectAppError(
          () => reorderProjects(bad, actor),
          'validation_error',
          422,
        );
      }
      expect(listProjectsAdmin().map((p) => [p.id, p.sortOrder])).toEqual(
        before,
      );

      const revCount = listRevisions({ entityType: 'project' }).length;
      reorderProjects([c.id, b.id, a.id], actor);
      expect(listRevisions({ entityType: 'project' })).toHaveLength(revCount);
    });
  });

  it('records update/delete snapshots with actor and restoreRevision resurrects a deleted project with same id', async () => {
    await withTestDb(() => {
      const created = createProject(baseProject, actor);
      const restoreActor: Actor = { type: 'token', id: 'tok_9' };
      updateProject(
        created.id,
        { translations: { en: { description: 'v2' } } },
        { type: 'session', id: 'user-1' },
      );
      deleteProject(created.id, restoreActor);
      const revs = listRevisions({
        entityType: 'project',
        entityId: created.id,
      });
      expect(revs.map((r) => JSON.parse(r.snapshot).action)).toEqual([
        'delete',
        'update',
        'create',
      ]);
      expect(revs.map((r) => [r.actorType, r.actorId])).toEqual([
        ['token', 'tok_9'],
        ['session', 'user-1'],
        ['token', 'tok_1'],
      ]);
      const [delEntity, updEntity, creEntity] = revs.map(
        (r) => JSON.parse(r.snapshot).entity,
      );
      expect(delEntity.translations.en).toBe('v2');
      expect(updEntity.translations.en).toBe('Alpha EN');
      expect(creEntity.slug).toBe('alpha');
      expect(creEntity.translations).toEqual({ en: 'Alpha EN', da: null });

      const result = restoreRevision(revs[0].id, {
        type: 'token',
        id: 'tok_9',
      });
      expect(result).toEqual({ entityType: 'project', entityId: created.id });
      expect(getProjectAdmin(created.id)?.slug).toBe(created.slug);
      const restored = getProjectAdmin(created.id);
      expect(restored?.translations.en).toBe('v2');
      expect(restored?.url).toBe('https://example.test/alpha');
      expect(getProject(created.id, { locale: 'en' })?.name).toBe('Alpha');

      const revsBefore = listRevisions({
        entityType: 'project',
        entityId: created.id,
      }).length;
      restoreRevision(revs[1].id, restoreActor);
      const after = listRevisions({
        entityType: 'project',
        entityId: created.id,
      });
      expect(after).toHaveLength(revsBefore + 1);
      expect(JSON.parse(after[0].snapshot)).toMatchObject({
        action: 'update',
        entity: { translations: { en: 'v2', da: null } },
      });
      expect(after[0].actorId).toBe('tok_9');
      expect(getProjectAdmin(created.id)?.translations.en).toBe('Alpha EN');

      expectAppError(
        () => restoreRevision(999_999, restoreActor),
        'not_found',
        404,
      );
      recordRevision(
        'unknown',
        1,
        { action: 'update', entity: {} },
        restoreActor,
      );
      const unknownRev = listRevisions({ entityType: 'unknown' })[0];
      expectAppError(
        () => restoreRevision(unknownRev.id, restoreActor),
        'invalid_revision',
        422,
      );
      recordRevision('project', created.id, 'not-an-envelope', restoreActor);
      const badEnvelope = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expectAppError(
        () => restoreRevision(badEnvelope.id, restoreActor),
        'invalid_revision',
        422,
      );
      recordRevision(
        'project',
        created.id,
        { action: 'update', entity: { id: created.id, slug: 'Bad Slug' } },
        restoreActor,
      );
      const badEntity = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expectAppError(
        () => restoreRevision(badEntity.id, restoreActor),
        'invalid_revision',
        422,
      );
      recordRevision(
        'project',
        created.id,
        { action: 'update', entity: { ...restored, id: 12_345 } },
        restoreActor,
      );
      const mismatched = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expectAppError(
        () => restoreRevision(mismatched.id, restoreActor),
        'invalid_revision',
        422,
      );
      recordRevision(
        'project',
        created.id,
        {
          action: 'update',
          entity: {
            ...restored,
            visibility: 'private',
            url: 'https://example.test/private',
          },
        },
        restoreActor,
      );
      const invalidPrivateUrl = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expectAppError(
        () => restoreRevision(invalidPrivateUrl.id, restoreActor),
        'invalid_revision',
        422,
      );
      expect(getProjectAdmin(created.id)).toMatchObject({
        visibility: 'public',
        url: 'https://example.test/alpha',
      });
      getDb()
        .prepare('UPDATE revisions SET snapshot = ? WHERE id = ?')
        .run('{corrupt', badEntity.id);
      expectAppError(
        () => restoreRevision(badEntity.id, restoreActor),
        'invalid_revision',
        422,
      );
      expect(getProjectAdmin(created.id)?.translations.en).toBe('Alpha EN');
    });
  });

  it('restores a profile revision through restoreRevision', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      updateProfile({ translations: { en: { tagline: 'EN new' } } }, actor);
      expect(getAdminProfile().translations.en.tagline).toBe('EN new');
      const revs = listRevisions({ entityType: 'profile', entityId: 1 });
      expect(revs).toHaveLength(1);
      const restoreActor: Actor = { type: 'session', id: 'user-2' };
      expect(restoreRevision(revs[0].id, restoreActor)).toEqual({
        entityType: 'profile',
        entityId: 1,
      });
      expect(getAdminProfile().translations.en.tagline).toBe('EN old');
      const after = listRevisions({ entityType: 'profile', entityId: 1 });
      expect(after).toHaveLength(2);
      expect(JSON.parse(after[0].snapshot).translations.en.tagline).toBe(
        'EN new',
      );
      expect(after[0].actorType).toBe('session');
      expect(after[0].actorId).toBe('user-2');

      recordRevision('profile', 1, { tagline: 'broken' }, restoreActor);
      const bad = listRevisions({ entityType: 'profile', entityId: 1 })[0];
      expectAppError(
        () => restoreRevision(bad.id, restoreActor),
        'invalid_revision',
        422,
      );
      expect(getAdminProfile().translations.en.tagline).toBe('EN old');
    });
  });

  it('creates, updates, reorders, hides, and restores experience', async () => {
    await withTestDb(() => {
      const first = createExperience(
        {
          company: 'Company One',
          startDate: '2018-01-01',
          endDate: '2020-12-31',
          published: true,
          translations: {
            en: { role: 'Developer', description: 'Builds things' },
            da: { role: 'Udvikler', description: 'Bygger ting' },
          },
        },
        actor,
      );
      const second = createExperience(
        {
          company: 'Company Two',
          startDate: '2021-01-01',
          endDate: null,
          published: false,
          translations: { en: { role: 'Lead', description: 'Leads things' } },
        },
        actor,
      );
      expect([first.sortOrder, second.sortOrder]).toEqual([0, 1]);
      expect(first.translations).toEqual({
        en: 'Developer',
        da: 'Udvikler',
      });
      expect(first.descriptionTranslations).toEqual({
        en: 'Builds things',
        da: 'Bygger ting',
      });
      expect(first.description).toBe('Builds things');
      expect(second.translations).toEqual({ en: 'Lead', da: null });
      expect(second.descriptionTranslations).toEqual({
        en: 'Leads things',
        da: null,
      });
      expect(getExperience(first.id, { locale: 'en' })).toMatchObject({
        company: 'Company One',
        role: 'Developer',
        description: 'Builds things',
        startDate: '2018-01-01',
        endDate: '2020-12-31',
        sortOrder: 0,
        published: true,
      });
      expect(getExperience(first.id, { locale: 'da' })).toMatchObject({
        role: 'Udvikler',
        description: 'Bygger ting',
      });
      expect(
        getExperience(second.id, { locale: 'da', includeDrafts: true }),
      ).toMatchObject({ role: 'Lead', description: 'Leads things' });
      expect(getExperience(second.id, { locale: 'en' })).toBeNull();
      expect(listExperience({ locale: 'en' }).map((e) => e.id)).toEqual([
        first.id,
      ]);
      expect(
        listExperience({ locale: 'en', includeDrafts: true }).map((e) => e.id),
      ).toEqual([first.id, second.id]);
      expect(listExperienceAdmin().map((e) => e.id)).toEqual([
        first.id,
        second.id,
      ]);
      expect(getExperience(first.id, { locale: 'en' })).not.toHaveProperty(
        'translations',
      );

      updateExperience(
        first.id,
        { translations: { da: { role: null } } },
        actor,
      );
      expect(getExperience(first.id, { locale: 'da' })?.role).toBe('Developer');
      expect(getExperience(first.id, { locale: 'da' })?.description).toBe(
        'Bygger ting',
      );
      expect(getExperienceAdmin(first.id)?.translations).toEqual({
        en: 'Developer',
        da: null,
      });
      updateExperience(
        first.id,
        {
          translations: {
            en: { role: 'Developer', description: 'Builds better things' },
            da: { description: null },
          },
        },
        actor,
      );
      expect(getExperienceAdmin(first.id)?.descriptionTranslations).toEqual({
        en: 'Builds better things',
        da: null,
      });
      expect(getExperience(first.id, { locale: 'da' })?.description).toBe(
        'Builds better things',
      );
      expect(
        getExperience(second.id, { locale: 'da', includeDrafts: true })?.role,
      ).toBe('Lead');

      const reordered = reorderExperience([second.id, first.id], actor);
      expect(reordered.map((e) => [e.id, e.sortOrder])).toEqual([
        [second.id, 0],
        [first.id, 1],
      ]);
      expect(
        listExperience({ locale: 'en', includeDrafts: true }).map((e) => e.id),
      ).toEqual([second.id, first.id]);
      expectAppError(
        () => reorderExperience([first.id], actor),
        'validation_error',
        422,
      );
      expectAppError(
        () => reorderExperience([first.id, first.id], actor),
        'validation_error',
        422,
      );
      expect(
        listRevisions({ entityType: 'experience' }).some(
          (rev) => JSON.parse(rev.snapshot).action === 'reorder',
        ),
      ).toBe(true);

      deleteExperience(second.id, actor);
      expect(getExperienceAdmin(second.id)).toBeNull();
      const del = listRevisions({
        entityType: 'experience',
        entityId: second.id,
      })[0];
      expect(JSON.parse(del.snapshot).action).toBe('delete');
      expect(restoreRevision(del.id, { type: 'token', id: 'tok_9' })).toEqual({
        entityType: 'experience',
        entityId: second.id,
      });
      expect(getExperienceAdmin(second.id)).toMatchObject({
        id: second.id,
        company: 'Company Two',
        startDate: '2021-01-01',
        endDate: null,
        sortOrder: 0,
      });
      expect(getExperience(second.id, { locale: 'da' })).toBeNull();
      expect(
        getExperience(second.id, { locale: 'da', includeDrafts: true })?.role,
      ).toBe('Lead');
      expect(getExperienceAdmin(second.id)?.descriptionTranslations).toEqual({
        en: 'Leads things',
        da: null,
      });

      recordRevision(
        'experience',
        first.id,
        {
          action: 'update',
          entity: {
            ...getExperienceAdmin(first.id),
            startDate: '2020-05-01',
            endDate: '2020-04-01',
          },
        },
        actor,
      );
      const bad = listRevisions({
        entityType: 'experience',
        entityId: first.id,
      })[0];
      expectAppError(
        () => restoreRevision(bad.id, actor),
        'invalid_revision',
        422,
      );
      expect(getExperienceAdmin(first.id)?.company).toBe('Company One');
    });
  });

  it('creates, updates, reorders, hides, and restores skills with label fallback', async () => {
    await withTestDb(() => {
      const first = createSkill(
        {
          name: 'TypeScript',
          published: true,
          translations: {
            en: { label: 'TS Lang' },
            da: { label: 'TS Dansk' },
          },
        },
        actor,
      );
      const second = createSkill(
        { name: 'SQLite', published: false } satisfies SkillInput,
        actor,
      );
      const third = createSkill({ name: 'Linux', published: true }, actor);
      expect([first.sortOrder, second.sortOrder, third.sortOrder]).toEqual([
        0, 1, 2,
      ]);
      expect(first.translations).toEqual({ en: 'TS Lang', da: 'TS Dansk' });
      expect(second.translations).toEqual({ en: null, da: null });
      expect(getSkill(first.id, { locale: 'en' })).toMatchObject({
        name: 'TypeScript',
        label: 'TS Lang',
      });
      expect(getSkill(first.id, { locale: 'da' })?.label).toBe('TS Dansk');
      expect(getSkill(first.id, { locale: 'en' })).not.toHaveProperty(
        'translations',
      );
      expect(getSkill(second.id, { locale: 'en' })).toBeNull();
      expect(listSkills({ locale: 'en' }).map((s) => s.name)).toEqual([
        'TypeScript',
        'Linux',
      ]);
      expect(
        listSkills({ locale: 'en', includeDrafts: true }).map((s) => s.name),
      ).toEqual(['TypeScript', 'SQLite', 'Linux']);
      expect(listSkillsAdmin()).toHaveLength(3);

      updateSkill(first.id, { translations: { da: { label: null } } }, actor);
      expect(getSkill(first.id, { locale: 'da' })?.label).toBe('TS Lang');
      expect(getSkill(third.id, { locale: 'da' })?.label).toBeNull();
      expect(
        getSkill(second.id, { locale: 'da', includeDrafts: true })?.label,
      ).toBeNull();
      expect(getSkillAdmin(first.id)?.translations).toEqual({
        en: 'TS Lang',
        da: null,
      });

      const renamed = updateSkill(
        third.id,
        { name: 'Linux Ops', translations: { en: { label: 'Linux Label' } } },
        actor,
      );
      expect(renamed.name).toBe('Linux Ops');
      expect(renamed.translations).toEqual({ en: 'Linux Label', da: null });

      const reordered = reorderSkills([third.id, first.id, second.id], actor);
      expect(reordered.map((s) => [s.name, s.sortOrder])).toEqual([
        ['Linux Ops', 0],
        ['TypeScript', 1],
        ['SQLite', 2],
      ]);
      expectAppError(
        () => reorderSkills([third.id, first.id], actor),
        'validation_error',
        422,
      );
      expectAppError(
        () => reorderSkills([third.id, first.id, first.id], actor),
        'validation_error',
        422,
      );
      expect(
        listRevisions({ entityType: 'skill' }).some(
          (rev) => JSON.parse(rev.snapshot).action === 'reorder',
        ),
      ).toBe(true);

      deleteSkill(third.id, actor);
      expect(getSkillAdmin(third.id)).toBeNull();
      const del = listRevisions({
        entityType: 'skill',
        entityId: third.id,
      })[0];
      expect(JSON.parse(del.snapshot).action).toBe('delete');
      expect(restoreRevision(del.id, { type: 'token', id: 'tok_9' })).toEqual({
        entityType: 'skill',
        entityId: third.id,
      });
      expect(getSkillAdmin(third.id)).toMatchObject({
        id: third.id,
        name: 'Linux Ops',
        sortOrder: 0,
        published: true,
      });
      expect(getSkillAdmin(third.id)?.translations).toEqual({
        en: 'Linux Label',
        da: null,
      });
      expect(getSkill(third.id, { locale: 'da' })?.label).toBe('Linux Label');
      expect(listSkills({ locale: 'en' }).map((s) => s.name)).toEqual([
        'Linux Ops',
        'TypeScript',
      ]);

      expectAppError(() => restoreRevision(999_999, actor), 'not_found', 404);
      recordRevision(
        'skill',
        first.id,
        { action: 'update', entity: { ...getSkillAdmin(first.id), name: '' } },
        actor,
      );
      const bad = listRevisions({
        entityType: 'skill',
        entityId: first.id,
      })[0];
      expectAppError(
        () => restoreRevision(bad.id, actor),
        'invalid_revision',
        422,
      );
      expect(getSkillAdmin(first.id)?.name).toBe('TypeScript');
    });
  });

  it('records a creation-style revision with the actor when restore resurrects a deleted item', async () => {
    await withTestDb(() => {
      const restoreActor: Actor = { type: 'session', id: 'user-restore' };

      const project = createProject(baseProject, actor);
      deleteProject(project.id, actor);
      const projectBefore = listRevisions({
        entityType: 'project',
        entityId: project.id,
      }).length;
      restoreRevision(
        listRevisions({ entityType: 'project', entityId: project.id })[0].id,
        restoreActor,
      );
      const projectRevs = listRevisions({
        entityType: 'project',
        entityId: project.id,
      });
      expect(projectRevs).toHaveLength(projectBefore + 1);
      expect(projectRevs[0].actorType).toBe('session');
      expect(projectRevs[0].actorId).toBe('user-restore');
      expect(JSON.parse(projectRevs[0].snapshot).action).toBe('create');
      expect(JSON.parse(projectRevs[0].snapshot).entity.id).toBe(project.id);

      const exp = createExperience(
        {
          company: 'Company',
          startDate: '2020-01-01',
          published: true,
          translations: { en: { role: 'Dev' } },
        },
        actor,
      );
      deleteExperience(exp.id, actor);
      const expBefore = listRevisions({
        entityType: 'experience',
        entityId: exp.id,
      }).length;
      restoreRevision(
        listRevisions({ entityType: 'experience', entityId: exp.id })[0].id,
        restoreActor,
      );
      const expRevs = listRevisions({
        entityType: 'experience',
        entityId: exp.id,
      });
      expect(expRevs).toHaveLength(expBefore + 1);
      expect(expRevs[0].actorType).toBe('session');
      expect(expRevs[0].actorId).toBe('user-restore');
      expect(JSON.parse(expRevs[0].snapshot).action).toBe('create');
      expect(JSON.parse(expRevs[0].snapshot).entity.id).toBe(exp.id);

      const skill = createSkill({ name: 'Skill', published: true }, actor);
      deleteSkill(skill.id, actor);
      const skillBefore = listRevisions({
        entityType: 'skill',
        entityId: skill.id,
      }).length;
      restoreRevision(
        listRevisions({ entityType: 'skill', entityId: skill.id })[0].id,
        restoreActor,
      );
      const skillRevs = listRevisions({
        entityType: 'skill',
        entityId: skill.id,
      });
      expect(skillRevs).toHaveLength(skillBefore + 1);
      expect(skillRevs[0].actorType).toBe('session');
      expect(skillRevs[0].actorId).toBe('user-restore');
      expect(JSON.parse(skillRevs[0].snapshot).action).toBe('create');
      expect(JSON.parse(skillRevs[0].snapshot).entity.id).toBe(skill.id);
    });
  });
});
