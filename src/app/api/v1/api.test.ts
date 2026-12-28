import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import packageJson from '../../../../package.json';
import { ADMIN_SESSION_COOKIE, createSession } from '../../../auth/sessions';
import { adminUsers, apiTokens } from '../../../db/schema';
import { resetTestDb, withTestDb } from '../../../db/test-db';
import { AppError } from '../../../lib/errors';
import { withApiAuth } from '../../../lib/http';
import { createAsset, updateAssetAlt } from '../../../services/media';
import content from '../../../seed/content.json';
import { listRevisions, recordRevision } from '../../../services/revision-log';
import { createApiToken, revokeApiToken } from '../../../services/tokens';
import type { Actor } from '../../../services/types';
import { seedTestContent } from '../../../test/seed';
import {
  GET as experienceListGet,
  POST as experiencePost,
} from './experience/route';
import {
  DELETE as experienceDelete,
  GET as experienceGet,
  PATCH as experiencePatch,
} from './experience/[id]/route';
import { POST as experienceReorderPost } from './experience/reorder/route';
import { recordBackupRun } from '../../../services/backups';
import { GET as backupStatsGet } from './stats/backups/route';
import { GET as healthGet } from './health/route';
import { GET as assetListGet, POST as assetPost } from './assets/route';
import {
  DELETE as assetDelete,
  GET as assetGet,
  PATCH as assetPatch,
} from './assets/[id]/route';
import { GET as profileGet, PATCH as profilePatch } from './profile/route';
import { GET as projectListGet, POST as projectPost } from './projects/route';
import {
  DELETE as projectDelete,
  GET as projectGet,
  PATCH as projectPatch,
} from './projects/[id]/route';
import { POST as projectReorderPost } from './projects/reorder/route';
import { POST as restorePost } from './revisions/[id]/restore/route';
import { GET as revisionsGet } from './revisions/route';
import { GET as skillListGet, POST as skillPost } from './skills/route';
import {
  DELETE as skillDelete,
  GET as skillGet,
  PATCH as skillPatch,
} from './skills/[id]/route';
import { POST as skillReorderPost } from './skills/reorder/route';

const adminActor: Actor = { type: 'session', id: '1' };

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

interface Tokens {
  readToken: string;
  readId: number;
  writeToken: string;
  writeId: number;
}

async function seedTokens(): Promise<Tokens> {
  seedTestContent();
  const read = await createApiToken(
    { name: 'Reader', scope: 'read' },
    adminActor,
  );
  const write = await createApiToken(
    { name: 'Writer', scope: 'write' },
    adminActor,
  );
  return {
    readToken: read.token,
    readId: read.record.id,
    writeToken: write.token,
    writeId: write.record.id,
  };
}

interface RequestOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

function makeRequest(
  method: string,
  path: string,
  options: RequestOptions = {},
): Request {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  const init: RequestInit = { method, headers };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  return new Request(`http://localhost${path}`, init);
}

function context(id: string | number) {
  return { params: Promise.resolve({ id: String(id) }) };
}

function seedProject(slug: string) {
  const project = content.projects.find((item) => item.slug === slug);
  if (!project) throw new Error(`Missing seed project: ${slug}`);
  return project;
}

afterEach(() => resetTestDb());

describe('API v1 health and auth', () => {
  it('returns health without authentication and matches package version', async () => {
    await withTestDb(async () => {
      const res = await healthGet();
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(await res.json()).toEqual({
        status: 'ok',
        version: packageJson.version,
      });
    });
  });

  it('rejects missing, malformed, revoked, and cookie-only auth and enforces scopes', async () => {
    await withTestDb(async (db) => {
      const tokens = await seedTokens();

      const missing = await profileGet(makeRequest('GET', '/api/v1/profile'));
      expect(missing.status).toBe(401);
      expect(missing.headers.get('x-robots-tag')).toBe('noindex');
      const missingBody = await missing.json();
      expect(Object.keys(missingBody)).toEqual(['error']);
      expect(Object.keys(missingBody.error)).toEqual(['code', 'message']);
      expect(missingBody.error.code).toBe('unauthorized');

      const malformed = await profileGet(
        makeRequest('GET', '/api/v1/profile', {
          headers: { Authorization: 'Bearer mst_not-a-real-token' },
        }),
      );
      expect(malformed.status).toBe(401);
      expect((await malformed.json()).error.code).toBe('unauthorized');

      const revoked = await createApiToken(
        { name: 'Revoked', scope: 'read' },
        adminActor,
      );
      revokeApiToken(revoked.record.id);
      const revokedRes = await profileGet(
        makeRequest('GET', '/api/v1/profile', { token: revoked.token }),
      );
      expect(revokedRes.status).toBe(401);
      expect((await revokedRes.json()).error.code).toBe('unauthorized');

      const now = new Date().toISOString();
      const admin = db
        .insert(adminUsers)
        .values({
          username: 'admin',
          passwordHash: 'not-used',
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: adminUsers.id })
        .get();
      if (!admin) throw new Error('Failed to create admin');
      const session = await createSession(admin.id);
      const cookieOnly = await profileGet(
        makeRequest('GET', '/api/v1/profile', {
          headers: {
            Cookie: `${ADMIN_SESSION_COOKIE}=${session.token}`,
          },
        }),
      );
      expect(cookieOnly.status).toBe(401);
      expect((await cookieOnly.json()).error.code).toBe('unauthorized');

      const readForbidden = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.readToken,
          body: {
            slug: 'nope',
            name: 'Nope',
            translations: { en: { description: 'Nope' } },
          },
        }),
      );
      expect(readForbidden.status).toBe(403);
      const forbiddenBody = await readForbidden.json();
      expect(Object.keys(forbiddenBody)).toEqual(['error']);
      expect(Object.keys(forbiddenBody.error)).toEqual(['code', 'message']);
      expect(forbiddenBody.error.code).toBe('forbidden');

      const writeAllowed = await profileGet(
        makeRequest('GET', '/api/v1/profile', { token: tokens.writeToken }),
      );
      expect(writeAllowed.status).toBe(200);
    });
  });

  it('rejects bearer tokens without the mst_ prefix even when a matching legacy hash exists', async () => {
    await withTestDb(async (db) => {
      const tokens = await seedTokens();
      const legacy = 'legacy-api-token-without-prefix';
      db.insert(apiTokens)
        .values({
          name: 'Legacy',
          tokenHash: createHash('sha256').update(legacy).digest('hex'),
          prefix: legacy.slice(0, 12),
          scope: 'read',
          lastUsedAt: null,
          revokedAt: null,
          createdBy: adminActor.id,
          createdAt: new Date().toISOString(),
        })
        .run();

      const res = await profileGet(
        makeRequest('GET', '/api/v1/profile', { token: legacy }),
      );
      expect(res.status).toBe(401);
      expect(tokens.readToken).toBeTruthy();
      expect(
        db
          .select()
          .from(apiTokens)
          .all()
          .find((row) => row.name === 'Legacy')?.lastUsedAt,
      ).toBeNull();
    });
  });

  it('maps malformed JSON to 422 and unknown errors to a generic 500 without leaks', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const malformed = await profilePatch(
        new Request('http://localhost/api/v1/profile', {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'application/json',
          },
          body: '{bad json',
        }),
      );
      expect(malformed.status).toBe(422);
      expect(malformed.headers.get('cache-control')).toBe('no-store');
      const malformedBody = await malformed.json();
      expect(Object.keys(malformedBody)).toEqual(['error']);
      expect(Object.keys(malformedBody.error)).toEqual(['code', 'message']);
      expect(malformedBody.error.code).toBe('validation_error');

      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const res = await withApiAuth(
          makeRequest('GET', '/api/v1/profile', { token: tokens.readToken }),
          'read',
          () => {
            throw new Error(`boom ${tokens.readToken} secret-body`);
          },
        );
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({
          error: {
            code: 'internal_error',
            message: 'Internal server error',
          },
        });
        expect(spy).toHaveBeenCalledTimes(1);
        const logged = String(spy.mock.calls[0][0]);
        expect(logged).not.toContain(tokens.readToken);
        expect(logged).not.toContain('secret-body');
        expect(JSON.parse(logged)).toEqual({
          category: 'internal_error',
          route: '/api/v1/profile',
          status: 500,
          durationMs: expect.any(Number),
        });
      } finally {
        spy.mockRestore();
      }
    });
  });

  it('maps non-allowlisted 5xx AppErrors to generic 500 with safe logging and passes allowlisted 5xx codes through', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const serverError = await withApiAuth(
          makeRequest('GET', '/api/v1/profile', { token: tokens.readToken }),
          'read',
          () => {
            throw new AppError(
              'profile_missing',
              500,
              'Profile is not initialized',
            );
          },
        );
        expect(serverError.status).toBe(500);
        expect(await serverError.json()).toEqual({
          error: {
            code: 'internal_error',
            message: 'Internal server error',
          },
        });
        expect(spy).toHaveBeenCalledTimes(1);
        const logged = String(spy.mock.calls[0][0]);
        expect(logged).not.toContain('profile_missing');
        expect(logged).not.toContain('Profile is not initialized');
        expect(JSON.parse(logged)).toEqual({
          category: 'internal_error',
          route: '/api/v1/profile',
          status: 500,
          durationMs: expect.any(Number),
        });

        spy.mockClear();
        const allowlisted = await withApiAuth(
          makeRequest('GET', '/api/v1/profile', { token: tokens.readToken }),
          'read',
          () => {
            throw new AppError(
              'umami_not_configured',
              503,
              'Umami not configured',
            );
          },
        );
        expect(allowlisted.status).toBe(503);
        expect(await allowlisted.json()).toEqual({
          error: {
            code: 'umami_not_configured',
            message: 'Umami not configured',
          },
        });
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });
  });
});

describe('API v1 profile', () => {
  it('serves public profile by locale and admin profile only to write tokens for locale=all', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const en = await profileGet(
        makeRequest('GET', '/api/v1/profile', { token: tokens.readToken }),
      );
      expect(en.status).toBe(200);
      const enBody = await en.json();
      expect(enBody.tagline).toBe(content.profileTranslations.en.tagline);
      expect(enBody.metaDescription).toBe(
        content.profileTranslations.en.metaDescription,
      );
      expect(enBody).not.toHaveProperty('translations');

      const da = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=da', {
          token: tokens.readToken,
        }),
      );
      expect(da.status).toBe(200);
      expect((await da.json()).tagline).toBe(
        content.profileTranslations.da.tagline,
      );

      const invalid = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=fr', {
          token: tokens.readToken,
        }),
      );
      expect(invalid.status).toBe(422);
      expect((await invalid.json()).error.code).toBe('validation_error');

      const allRead = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=all', {
          token: tokens.readToken,
        }),
      );
      expect(allRead.status).toBe(403);
      expect((await allRead.json()).error.code).toBe('forbidden');

      const allWrite = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=all', {
          token: tokens.writeToken,
        }),
      );
      expect(allWrite.status).toBe(200);
      const allBody = await allWrite.json();
      expect(allBody.translations.en.tagline).toBe(
        content.profileTranslations.en.tagline,
      );
      expect(allBody.translations.da.tagline).toBe(
        content.profileTranslations.da.tagline,
      );
      expect(allBody).toHaveProperty('updatedAt');

      const writePublic = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=da', {
          token: tokens.writeToken,
        }),
      );
      expect(writePublic.status).toBe(200);
      const writePublicBody = await writePublic.json();
      expect(writePublicBody.tagline).toBe(
        content.profileTranslations.da.tagline,
      );
      expect(writePublicBody).not.toHaveProperty('translations');
    });
  });

  it('merges patches per locale, normalizes blanks, rejects unknown fields, and records the token actor', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const originalDa = content.profileTranslations.da.tagline;

      const patchEn = await profilePatch(
        makeRequest('PATCH', '/api/v1/profile', {
          token: tokens.writeToken,
          body: { translations: { en: { tagline: 'API EN' } } },
        }),
      );
      expect(patchEn.status).toBe(200);
      const patchEnBody = await patchEn.json();
      expect(patchEnBody.translations.en.tagline).toBe('API EN');
      expect(patchEnBody.translations.da.tagline).toBe(originalDa);
      const latestRevision = listRevisions({
        entityType: 'profile',
        entityId: 1,
      })[0];
      expect(latestRevision.actorType).toBe('token');
      expect(latestRevision.actorId).toBe(String(tokens.writeId));

      const getEn = await profileGet(
        makeRequest('GET', '/api/v1/profile', { token: tokens.readToken }),
      );
      expect((await getEn.json()).tagline).toBe('API EN');

      const getDa = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=da', {
          token: tokens.readToken,
        }),
      );
      expect((await getDa.json()).tagline).toBe(originalDa);

      const clearDa = await profilePatch(
        makeRequest('PATCH', '/api/v1/profile', {
          token: tokens.writeToken,
          body: { translations: { da: { tagline: null } } },
        }),
      );
      expect(clearDa.status).toBe(200);
      expect((await clearDa.json()).translations.da.tagline).toBeNull();

      const fallbackDa = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=da', {
          token: tokens.readToken,
        }),
      );
      expect((await fallbackDa.json()).tagline).toBe('API EN');

      const emptyEn = await profilePatch(
        makeRequest('PATCH', '/api/v1/profile', {
          token: tokens.writeToken,
          body: { translations: { en: { tagline: '' } } },
        }),
      );
      expect(emptyEn.status).toBe(200);
      const emptyBody = await emptyEn.json();
      expect(emptyBody.translations.en.tagline).toBeNull();
      expect(emptyBody.translations.da.tagline).toBeNull();

      const unknown = await profilePatch(
        makeRequest('PATCH', '/api/v1/profile', {
          token: tokens.writeToken,
          body: { unknownField: true },
        }),
      );
      expect(unknown.status).toBe(422);
      expect((await unknown.json()).error.code).toBe('validation_error');

      const readPatch = await profilePatch(
        makeRequest('PATCH', '/api/v1/profile', {
          token: tokens.readToken,
          body: { translations: { en: { tagline: 'Nope' } } },
        }),
      );
      expect(readPatch.status).toBe(403);
      expect((await readPatch.json()).error.code).toBe('forbidden');
    });
  });

  it('rejects non-root-relative avatarPath and faviconPath with 422 and no revision', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const before = listRevisions({
        entityType: 'profile',
        entityId: 1,
      }).length;

      for (const field of ['avatarPath', 'faviconPath']) {
        const res = await profilePatch(
          makeRequest('PATCH', '/api/v1/profile', {
            token: tokens.writeToken,
            body: { [field]: 'https://evil.example/x.png' },
          }),
        );
        expect(res.status).toBe(422);
        expect((await res.json()).error.code).toBe('validation_error');
      }

      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(before);
      const allRes = await profileGet(
        makeRequest('GET', '/api/v1/profile?locale=all', {
          token: tokens.writeToken,
        }),
      );
      const admin = await allRes.json();
      expect(admin.avatarPath).toBe(content.profile.avatarPath);
      expect(admin.faviconPath).toBe(content.profile.faviconPath);
    });
  });
});

describe('API v1 projects', () => {
  it('accepts coverAssetId on create and update and returns coverImage with locale alt fallback', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const asset = await createAsset({
        filename: 'cover.png',
        data: PNG,
        altEn: 'Cover EN',
      });

      const missing = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'cover-missing',
            name: 'Cover Missing',
            coverAssetId: 999_999,
            translations: { en: { description: 'Missing' } },
          },
        }),
      );
      expect(missing.status).toBe(422);
      expect((await missing.json()).error.code).toBe('validation_error');

      const createdRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'cover-project',
            name: 'Cover Project',
            coverAssetId: asset.id,
            translations: { en: { description: 'Cover project EN' } },
          },
        }),
      );
      expect(createdRes.status).toBe(201);
      const created = await createdRes.json();
      expect(created.coverAssetId).toBe(asset.id);
      expect(created.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });

      const readGet = await (
        await projectGet(
          makeRequest('GET', `/api/v1/projects/${created.id}`, {
            token: tokens.readToken,
          }),
          context(created.id),
        )
      ).json();
      expect(readGet.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });
      expect(readGet).not.toHaveProperty('coverAssetId');

      updateAssetAlt(asset.id, { altDa: 'Cover DA' });
      const daGet = await (
        await projectGet(
          makeRequest('GET', `/api/v1/projects/${created.id}?locale=da`, {
            token: tokens.readToken,
          }),
          context(created.id),
        )
      ).json();
      expect(daGet.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover DA',
      });

      // Private projects keep the cover while urls stay masked for read tokens.
      await projectPatch(
        makeRequest('PATCH', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
          body: { visibility: 'private', url: null },
        }),
        context(created.id),
      );
      const privGet = await (
        await projectGet(
          makeRequest('GET', `/api/v1/projects/${created.id}`, {
            token: tokens.readToken,
          }),
          context(created.id),
        )
      ).json();
      expect(privGet.url).toBeNull();
      expect(privGet.coverImage).toEqual({
        url: asset.coverUrl,
        alt: 'Cover EN',
      });

      const clearedRes = await projectPatch(
        makeRequest('PATCH', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
          body: { visibility: 'public', url: null, coverAssetId: null },
        }),
        context(created.id),
      );
      const cleared = await clearedRes.json();
      expect(cleared.coverAssetId).toBeNull();
      expect(cleared.coverImage).toBeNull();
    });
  });

  it('masks url and repoUrl for private projects to read tokens but keeps repoUrl for write tokens', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const createdRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'private-repo',
            name: 'Private Repo',
            visibility: 'private',
            repoUrl: 'https://example.test/private-repo',
            translations: { en: { description: 'Private EN' } },
          },
        }),
      );
      expect(createdRes.status).toBe(201);
      const created = await createdRes.json();
      expect(created.url).toBeNull();
      expect(created.repoUrl).toBe('https://example.test/private-repo');

      const readList = await (
        await projectListGet(
          makeRequest('GET', '/api/v1/projects', { token: tokens.readToken }),
        )
      ).json();
      const readItem = readList.find(
        (project: { slug: string }) => project.slug === 'private-repo',
      );
      expect(readItem).toMatchObject({
        url: null,
        repoUrl: null,
        visibility: 'private',
      });

      const writeGet = await (
        await projectGet(
          makeRequest('GET', `/api/v1/projects/${created.id}`, {
            token: tokens.writeToken,
          }),
          context(created.id),
        )
      ).json();
      expect(writeGet.repoUrl).toBe('https://example.test/private-repo');
      expect(writeGet.url).toBeNull();
    });
  });

  it('hides drafts from read tokens and supports CRUD, revisions, and reorder with token actors', async () => {
    await withTestDb(async (db) => {
      const tokens = await seedTokens();
      db.prepare(
        "UPDATE projects SET published = 0 WHERE slug = 'pillar'",
      ).run();
      const pillar = db
        .prepare("SELECT id FROM projects WHERE slug = 'pillar'")
        .get() as { id: number };
      const pillarSeed = seedProject('pillar');

      const readListRes = await projectListGet(
        makeRequest('GET', '/api/v1/projects', { token: tokens.readToken }),
      );
      expect(readListRes.status).toBe(200);
      const readList = await readListRes.json();
      expect(readList).toHaveLength(11);
      expect(
        readList.some((project: { slug: string }) => project.slug === 'pillar'),
      ).toBe(false);
      expect(readList[0]).not.toHaveProperty('translations');
      expect(readList[0].description).toBe(content.projects[0].description.en);

      const daList = await projectListGet(
        makeRequest('GET', '/api/v1/projects?locale=da', {
          token: tokens.readToken,
        }),
      );
      expect((await daList.json())[0].description).toBe(
        content.projects[0].description.da,
      );

      const writeListRes = await projectListGet(
        makeRequest('GET', '/api/v1/projects', { token: tokens.writeToken }),
      );
      expect(writeListRes.status).toBe(200);
      const writeList = await writeListRes.json();
      expect(writeList).toHaveLength(12);
      const pillarAdmin = writeList.find(
        (project: { slug: string }) => project.slug === 'pillar',
      );
      expect(pillarAdmin.published).toBe(false);
      expect(pillarAdmin.translations).toEqual({
        en: pillarSeed.description.en,
        da: pillarSeed.description.da,
      });

      const draftRead = await projectGet(
        makeRequest('GET', `/api/v1/projects/${pillar.id}`, {
          token: tokens.readToken,
        }),
        context(pillar.id),
      );
      expect(draftRead.status).toBe(404);
      expect((await draftRead.json()).error.code).toBe('not_found');

      const draftWrite = await projectGet(
        makeRequest('GET', `/api/v1/projects/${pillar.id}`, {
          token: tokens.writeToken,
        }),
        context(pillar.id),
      );
      expect(draftWrite.status).toBe(200);
      expect((await draftWrite.json()).translations.da).toBe(
        pillarSeed.description.da,
      );

      for (const badId of ['abc', '0', '-1', '1.5']) {
        const res = await projectGet(
          makeRequest('GET', `/api/v1/projects/${badId}`, {
            token: tokens.readToken,
          }),
          context(badId),
        );
        expect(res.status).toBe(404);
        expect((await res.json()).error.code).toBe('not_found');
      }

      const missing = await projectGet(
        makeRequest('GET', '/api/v1/projects/999999', {
          token: tokens.writeToken,
        }),
        context(999999),
      );
      expect(missing.status).toBe(404);
      expect((await missing.json()).error.code).toBe('not_found');

      const badUrl = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'bad-url',
            name: 'Bad URL',
            url: 'javascript:alert(1)',
            translations: { en: { description: 'Bad' } },
          },
        }),
      );
      expect(badUrl.status).toBe(422);
      expect((await badUrl.json()).error.code).toBe('validation_error');

      const projectInput = {
        slug: 'api-project',
        name: 'API Project',
        url: 'https://example.test/api-project',
        visibility: 'public',
        published: true,
        translations: {
          en: { description: 'API project EN' },
          da: { description: 'API project DA' },
        },
      };
      const createdRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: projectInput,
        }),
      );
      expect(createdRes.status).toBe(201);
      expect(createdRes.headers.get('cache-control')).toBe('no-store');
      const created = await createdRes.json();
      expect(created.id).toBeGreaterThan(0);
      expect(created).toMatchObject({
        slug: 'api-project',
        name: 'API Project',
        translations: { en: 'API project EN', da: 'API project DA' },
      });
      expect(created.createdAt).toBeTruthy();
      const createRevision = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expect(createRevision.actorType).toBe('token');
      expect(createRevision.actorId).toBe(String(tokens.writeId));

      const conflict = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: projectInput,
        }),
      );
      expect(conflict.status).toBe(409);
      expect((await conflict.json()).error.code).toBe('conflict');

      const readCreated = await projectGet(
        makeRequest('GET', `/api/v1/projects/${created.id}?locale=da`, {
          token: tokens.readToken,
        }),
        context(created.id),
      );
      expect(readCreated.status).toBe(200);
      const readCreatedBody = await readCreated.json();
      expect(readCreatedBody.description).toBe('API project DA');
      expect(readCreatedBody).not.toHaveProperty('translations');

      const patchedRes = await projectPatch(
        makeRequest('PATCH', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
          body: {
            translations: { en: { description: 'API project EN v2' } },
          },
        }),
        context(created.id),
      );
      expect(patchedRes.status).toBe(200);
      const patched = await patchedRes.json();
      expect(patched.name).toBe('API Project');
      expect(patched.translations).toEqual({
        en: 'API project EN v2',
        da: 'API project DA',
      });

      const delRes = await projectDelete(
        makeRequest('DELETE', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(delRes.status).toBe(200);
      expect(await delRes.json()).toEqual({ ok: true });

      const afterDelete = await projectGet(
        makeRequest('GET', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(afterDelete.status).toBe(404);

      const revsRes = await revisionsGet(
        makeRequest(
          'GET',
          `/api/v1/revisions?entityType=project&entityId=${created.id}`,
          { token: tokens.writeToken },
        ),
      );
      expect(revsRes.status).toBe(200);
      const revs = await revsRes.json();
      expect(
        revs.map((revision: { snapshot: { action: string } }) => {
          return revision.snapshot.action;
        }),
      ).toEqual(['delete', 'update', 'create']);
      expect(revs[0].snapshot.entity.id).toBe(created.id);
      expect(revs[0].snapshot.entity.translations.en).toBe('API project EN v2');
      expect(revs[0].actorType).toBe('token');
      expect(revs[0].actorId).toBe(String(tokens.writeId));

      const restoreRes = await restorePost(
        makeRequest('POST', `/api/v1/revisions/${revs[0].id}/restore`, {
          token: tokens.writeToken,
        }),
        context(revs[0].id),
      );
      expect(restoreRes.status).toBe(200);
      expect(await restoreRes.json()).toEqual({
        entityType: 'project',
        entityId: created.id,
      });

      const restoredRes = await projectGet(
        makeRequest('GET', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(restoredRes.status).toBe(200);
      expect((await restoredRes.json()).translations.en).toBe(
        'API project EN v2',
      );
      const restoreRevision = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      expect(restoreRevision.actorType).toBe('token');
      expect(restoreRevision.actorId).toBe(String(tokens.writeId));

      const allRes = await projectListGet(
        makeRequest('GET', '/api/v1/projects', { token: tokens.writeToken }),
      );
      const allIds = (await allRes.json()).map(
        (project: { id: number }) => project.id,
      );
      expect(allIds).toHaveLength(13);
      const reversed = [...allIds].reverse();
      const reorderRes = await projectReorderPost(
        makeRequest('POST', '/api/v1/projects/reorder', {
          token: tokens.writeToken,
          body: { ids: reversed },
        }),
      );
      expect(reorderRes.status).toBe(200);
      const reordered = await reorderRes.json();
      expect(reordered.map((project: { id: number }) => project.id)).toEqual(
        reversed,
      );
      expect(
        reordered.map((project: { sortOrder: number }) => project.sortOrder),
      ).toEqual(reversed.map((_: number, index: number) => index));
      const reorderRevision = listRevisions({ entityType: 'project' })[0];
      expect(reorderRevision.actorType).toBe('token');
      expect(reorderRevision.actorId).toBe(String(tokens.writeId));

      const badReorder = await projectReorderPost(
        makeRequest('POST', '/api/v1/projects/reorder', {
          token: tokens.writeToken,
          body: { ids: [allIds[0]] },
        }),
      );
      expect(badReorder.status).toBe(422);
      expect((await badReorder.json()).error.code).toBe('validation_error');
    });
  });
});

describe('API v1 experience', () => {
  it('supports draft visibility, create, update, delete, restore, and reorder', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const readListRes = await experienceListGet(
        makeRequest('GET', '/api/v1/experience', {
          token: tokens.readToken,
        }),
      );
      expect(readListRes.status).toBe(200);
      const readList = await readListRes.json();
      expect(readList).toHaveLength(8);
      expect(readList[0]).not.toHaveProperty('translations');
      expect(readList[0].role).toBe(content.experience[0].role.en);
      expect(readList[0].description).toBe(
        content.experience[0].description.en,
      );

      const daList = await experienceListGet(
        makeRequest('GET', '/api/v1/experience?locale=da', {
          token: tokens.readToken,
        }),
      );
      const daExperience = await daList.json();
      expect(daExperience[0].role).toBe(content.experience[0].role.da);
      expect(daExperience[0].description).toBe(
        content.experience[0].description.da,
      );

      const writeList = await (
        await experienceListGet(
          makeRequest('GET', '/api/v1/experience', {
            token: tokens.writeToken,
          }),
        )
      ).json();
      expect(writeList).toHaveLength(8);
      expect(writeList[0]).toHaveProperty('translations');

      const createdRes = await experiencePost(
        makeRequest('POST', '/api/v1/experience', {
          token: tokens.writeToken,
          body: {
            company: 'API Co',
            startDate: '2024-01-01',
            endDate: null,
            published: false,
            translations: {
              en: { role: 'API Engineer', description: 'API builds things' },
              da: { role: 'API Ingeniør', description: 'API bygger ting' },
            },
          },
        }),
      );
      expect(createdRes.status).toBe(201);
      const created = await createdRes.json();
      expect(created).toMatchObject({
        company: 'API Co',
        published: false,
        translations: { en: 'API Engineer', da: 'API Ingeniør' },
        descriptionTranslations: {
          en: 'API builds things',
          da: 'API bygger ting',
        },
        description: 'API builds things',
      });

      const readAfterCreate = await (
        await experienceListGet(
          makeRequest('GET', '/api/v1/experience', {
            token: tokens.readToken,
          }),
        )
      ).json();
      expect(readAfterCreate).toHaveLength(8);
      expect(
        readAfterCreate.some((item: { id: number }) => item.id === created.id),
      ).toBe(false);
      const writeAfterCreate = await (
        await experienceListGet(
          makeRequest('GET', '/api/v1/experience', {
            token: tokens.writeToken,
          }),
        )
      ).json();
      expect(writeAfterCreate).toHaveLength(9);

      const draftRead = await experienceGet(
        makeRequest('GET', `/api/v1/experience/${created.id}`, {
          token: tokens.readToken,
        }),
        context(created.id),
      );
      expect(draftRead.status).toBe(404);
      const draftWrite = await experienceGet(
        makeRequest('GET', `/api/v1/experience/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(draftWrite.status).toBe(200);
      const draftBody = await draftWrite.json();
      expect(draftBody.translations.da).toBe('API Ingeniør');
      expect(draftBody.descriptionTranslations.da).toBe('API bygger ting');

      const patchedRes = await experiencePatch(
        makeRequest('PATCH', `/api/v1/experience/${created.id}`, {
          token: tokens.writeToken,
          body: {
            translations: {
              en: { role: 'API Engineer v2', description: 'API builds v2' },
              da: { description: null },
            },
          },
        }),
        context(created.id),
      );
      expect(patchedRes.status).toBe(200);
      const patched = await patchedRes.json();
      expect(patched.translations).toEqual({
        en: 'API Engineer v2',
        da: 'API Ingeniør',
      });
      expect(patched.descriptionTranslations).toEqual({
        en: 'API builds v2',
        da: null,
      });

      const badDates = await experiencePatch(
        makeRequest('PATCH', `/api/v1/experience/${created.id}`, {
          token: tokens.writeToken,
          body: { endDate: '2023-01-01' },
        }),
        context(created.id),
      );
      expect(badDates.status).toBe(422);
      expect((await badDates.json()).error.code).toBe('validation_error');

      const delRes = await experienceDelete(
        makeRequest('DELETE', `/api/v1/experience/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(delRes.status).toBe(200);
      expect(await delRes.json()).toEqual({ ok: true });

      const revs = await (
        await revisionsGet(
          makeRequest(
            'GET',
            `/api/v1/revisions?entityType=experience&entityId=${created.id}`,
            { token: tokens.writeToken },
          ),
        )
      ).json();
      expect(revs[0].snapshot.action).toBe('delete');
      expect(revs[0].actorType).toBe('token');
      expect(revs[0].actorId).toBe(String(tokens.writeId));

      const restored = await restorePost(
        makeRequest('POST', `/api/v1/revisions/${revs[0].id}/restore`, {
          token: tokens.writeToken,
        }),
        context(revs[0].id),
      );
      expect(restored.status).toBe(200);
      expect(await restored.json()).toEqual({
        entityType: 'experience',
        entityId: created.id,
      });

      const allRes = await experienceListGet(
        makeRequest('GET', '/api/v1/experience', {
          token: tokens.writeToken,
        }),
      );
      const allIds = (await allRes.json()).map(
        (item: { id: number }) => item.id,
      );
      expect(allIds).toHaveLength(9);
      const reversed = [...allIds].reverse();
      const reorderRes = await experienceReorderPost(
        makeRequest('POST', '/api/v1/experience/reorder', {
          token: tokens.writeToken,
          body: { ids: reversed },
        }),
      );
      expect(reorderRes.status).toBe(200);
      expect(
        (await reorderRes.json()).map((item: { id: number }) => item.id),
      ).toEqual(reversed);

      const badReorder = await experienceReorderPost(
        makeRequest('POST', '/api/v1/experience/reorder', {
          token: tokens.writeToken,
          body: { ids: [allIds[0]] },
        }),
      );
      expect(badReorder.status).toBe(422);
      expect((await badReorder.json()).error.code).toBe('validation_error');
    });
  });
});

describe('API v1 skills', () => {
  it('supports draft visibility, create, update, delete, restore, and reorder', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const readListRes = await skillListGet(
        makeRequest('GET', '/api/v1/skills', { token: tokens.readToken }),
      );
      expect(readListRes.status).toBe(200);
      const readList = await readListRes.json();
      expect(readList).toHaveLength(36);
      expect(readList[0]).not.toHaveProperty('translations');
      expect(readList[0].name).toBe(content.skills[0].name);

      const writeList = await (
        await skillListGet(
          makeRequest('GET', '/api/v1/skills', { token: tokens.writeToken }),
        )
      ).json();
      expect(writeList).toHaveLength(36);
      expect(writeList[0]).toHaveProperty('translations');

      const createdRes = await skillPost(
        makeRequest('POST', '/api/v1/skills', {
          token: tokens.writeToken,
          body: {
            name: 'API Skill',
            published: false,
            translations: {
              en: { label: 'API Skill EN' },
              da: { label: 'API Skill DA' },
            },
          },
        }),
      );
      expect(createdRes.status).toBe(201);
      const created = await createdRes.json();
      expect(created).toMatchObject({
        name: 'API Skill',
        published: false,
        translations: { en: 'API Skill EN', da: 'API Skill DA' },
      });

      const readAfterCreate = await (
        await skillListGet(
          makeRequest('GET', '/api/v1/skills', { token: tokens.readToken }),
        )
      ).json();
      expect(readAfterCreate).toHaveLength(36);
      const writeAfterCreate = await (
        await skillListGet(
          makeRequest('GET', '/api/v1/skills', { token: tokens.writeToken }),
        )
      ).json();
      expect(writeAfterCreate).toHaveLength(37);

      const draftRead = await skillGet(
        makeRequest('GET', `/api/v1/skills/${created.id}`, {
          token: tokens.readToken,
        }),
        context(created.id),
      );
      expect(draftRead.status).toBe(404);
      const draftWrite = await skillGet(
        makeRequest('GET', `/api/v1/skills/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(draftWrite.status).toBe(200);
      expect((await draftWrite.json()).translations).toEqual({
        en: 'API Skill EN',
        da: 'API Skill DA',
      });

      const patchedEn = await skillPatch(
        makeRequest('PATCH', `/api/v1/skills/${created.id}`, {
          token: tokens.writeToken,
          body: { translations: { en: { label: 'API Skill EN v2' } } },
        }),
        context(created.id),
      );
      expect(patchedEn.status).toBe(200);
      expect((await patchedEn.json()).translations).toEqual({
        en: 'API Skill EN v2',
        da: 'API Skill DA',
      });

      const publishAndClear = await skillPatch(
        makeRequest('PATCH', `/api/v1/skills/${created.id}`, {
          token: tokens.writeToken,
          body: {
            published: true,
            translations: { da: { label: null } },
          },
        }),
        context(created.id),
      );
      expect(publishAndClear.status).toBe(200);
      expect((await publishAndClear.json()).translations).toEqual({
        en: 'API Skill EN v2',
        da: null,
      });

      const readPublished = await skillGet(
        makeRequest('GET', `/api/v1/skills/${created.id}?locale=da`, {
          token: tokens.readToken,
        }),
        context(created.id),
      );
      expect(readPublished.status).toBe(200);
      expect((await readPublished.json()).label).toBe('API Skill EN v2');

      const delRes = await skillDelete(
        makeRequest('DELETE', `/api/v1/skills/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(delRes.status).toBe(200);
      expect(await delRes.json()).toEqual({ ok: true });

      const revs = await (
        await revisionsGet(
          makeRequest(
            'GET',
            `/api/v1/revisions?entityType=skill&entityId=${created.id}`,
            { token: tokens.writeToken },
          ),
        )
      ).json();
      expect(revs[0].snapshot.action).toBe('delete');
      expect(revs[0].actorType).toBe('token');
      expect(revs[0].actorId).toBe(String(tokens.writeId));

      const restored = await restorePost(
        makeRequest('POST', `/api/v1/revisions/${revs[0].id}/restore`, {
          token: tokens.writeToken,
        }),
        context(revs[0].id),
      );
      expect(restored.status).toBe(200);
      expect(await restored.json()).toEqual({
        entityType: 'skill',
        entityId: created.id,
      });

      const allRes = await skillListGet(
        makeRequest('GET', '/api/v1/skills', { token: tokens.writeToken }),
      );
      const allIds = (await allRes.json()).map(
        (item: { id: number }) => item.id,
      );
      expect(allIds).toHaveLength(37);
      const reversed = [...allIds].reverse();
      const reorderRes = await skillReorderPost(
        makeRequest('POST', '/api/v1/skills/reorder', {
          token: tokens.writeToken,
          body: { ids: reversed },
        }),
      );
      expect(reorderRes.status).toBe(200);
      expect(
        (await reorderRes.json()).map((item: { id: number }) => item.id),
      ).toEqual(reversed);

      const badReorder = await skillReorderPost(
        makeRequest('POST', '/api/v1/skills/reorder', {
          token: tokens.writeToken,
          body: { ids: [allIds[0]] },
        }),
      );
      expect(badReorder.status).toBe(422);
      expect((await badReorder.json()).error.code).toBe('validation_error');
    });
  });
});

describe('API v1 revisions', () => {
  it('requires write scope for listing revisions', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const unauthenticated = await revisionsGet(
        makeRequest('GET', '/api/v1/revisions'),
      );
      expect(unauthenticated.status).toBe(401);
      expect((await unauthenticated.json()).error.code).toBe('unauthorized');

      const readRes = await revisionsGet(
        makeRequest('GET', '/api/v1/revisions', { token: tokens.readToken }),
      );
      expect(readRes.status).toBe(403);
      const readBody = await readRes.json();
      expect(Object.keys(readBody)).toEqual(['error']);
      expect(Object.keys(readBody.error)).toEqual(['code', 'message']);
      expect(readBody.error.code).toBe('forbidden');

      const writeRes = await revisionsGet(
        makeRequest('GET', '/api/v1/revisions', { token: tokens.writeToken }),
      );
      expect(writeRes.status).toBe(200);
      expect(Array.isArray(await writeRes.json())).toBe(true);
    });
  });

  it('filters newest-first with parsed snapshots and rejects invalid filters', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const createdRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'revision-target',
            name: 'Revision Target',
            translations: { en: { description: 'Revision EN' } },
          },
        }),
      );
      const created = await createdRes.json();
      const patched = await projectPatch(
        makeRequest('PATCH', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
          body: { name: 'Revision Target v2' },
        }),
        context(created.id),
      );
      expect(patched.status).toBe(200);
      const deleted = await projectDelete(
        makeRequest('DELETE', `/api/v1/projects/${created.id}`, {
          token: tokens.writeToken,
        }),
        context(created.id),
      );
      expect(deleted.status).toBe(200);

      const filteredRes = await revisionsGet(
        makeRequest(
          'GET',
          `/api/v1/revisions?entityType=project&entityId=${created.id}`,
          { token: tokens.writeToken },
        ),
      );
      expect(filteredRes.status).toBe(200);
      const filtered = await filteredRes.json();
      expect(
        filtered.map((revision: { snapshot: { action: string } }) => {
          return revision.snapshot.action;
        }),
      ).toEqual(['delete', 'update', 'create']);
      for (const revision of filtered) {
        expect(typeof revision.snapshot).toBe('object');
        expect(revision.entityType).toBe('project');
        expect(revision.entityId).toBe(created.id);
        expect(revision.actorType).toBe('token');
        expect(revision.actorId).toBe(String(tokens.writeId));
      }

      const allRes = await revisionsGet(
        makeRequest('GET', '/api/v1/revisions', { token: tokens.writeToken }),
      );
      expect(allRes.status).toBe(200);
      const all = await allRes.json();
      expect(all.length).toBeGreaterThanOrEqual(filtered.length);
      for (let index = 1; index < all.length; index += 1) {
        expect(all[index - 1].id).toBeGreaterThan(all[index].id);
      }
      expect(
        all.some((revision: { id: number }) => revision.id === filtered[0].id),
      ).toBe(true);
      expect(
        all.every((revision: { snapshot: unknown }) => {
          return typeof revision.snapshot === 'object';
        }),
      ).toBe(true);

      for (const query of [
        'entityId=abc',
        'entityId=0',
        'entityId=-1',
        'entityId=1.5',
        'entityType=bogus',
        'entityType=',
      ]) {
        const res = await revisionsGet(
          makeRequest('GET', `/api/v1/revisions?${query}`, {
            token: tokens.writeToken,
          }),
        );
        expect(res.status).toBe(422);
        expect((await res.json()).error.code).toBe('validation_error');
      }
    });
  });

  it('enforces write scope for restore, returns 404 for unknown ids, and rejects invalid snapshots', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const createdRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'restore-target',
            name: 'Restore Target',
            translations: { en: { description: 'Restore EN' } },
          },
        }),
      );
      const created = await createdRes.json();
      const createRevision = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];

      const readRestore = await restorePost(
        makeRequest('POST', `/api/v1/revisions/${createRevision.id}/restore`, {
          token: tokens.readToken,
        }),
        context(createRevision.id),
      );
      expect(readRestore.status).toBe(403);
      expect((await readRestore.json()).error.code).toBe('forbidden');

      const unknown = await restorePost(
        makeRequest('POST', '/api/v1/revisions/999999/restore', {
          token: tokens.writeToken,
        }),
        context(999999),
      );
      expect(unknown.status).toBe(404);
      expect((await unknown.json()).error.code).toBe('not_found');

      for (const badId of ['abc', '0', '-2']) {
        const res = await restorePost(
          makeRequest('POST', `/api/v1/revisions/${badId}/restore`, {
            token: tokens.writeToken,
          }),
          context(badId),
        );
        expect(res.status).toBe(404);
        expect((await res.json()).error.code).toBe('not_found');
      }

      recordRevision(
        'project',
        created.id,
        { action: 'update', entity: { id: created.id } },
        { type: 'token', id: String(tokens.writeId) },
      );
      const invalidRevision = listRevisions({
        entityType: 'project',
        entityId: created.id,
      })[0];
      const invalidRestore = await restorePost(
        makeRequest('POST', `/api/v1/revisions/${invalidRevision.id}/restore`, {
          token: tokens.writeToken,
        }),
        context(invalidRevision.id),
      );
      expect(invalidRestore.status).toBe(422);
      const invalidBody = await invalidRestore.json();
      expect(Object.keys(invalidBody)).toEqual(['error']);
      expect(invalidBody.error.code).toBe('invalid_revision');
    });
  });
});

describe('API v1 assets', () => {
  it('enforces read/write scopes, multipart upload, alt updates, and delete usage checks', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const jpeg = await sharp({
        create: {
          width: 16,
          height: 12,
          channels: 3,
          background: { r: 220, g: 80, b: 40 },
        },
      })
        .jpeg()
        .toBuffer();
      const webp = await sharp({
        create: {
          width: 16,
          height: 12,
          channels: 4,
          background: { r: 40, g: 180, b: 90, alpha: 1 },
        },
      })
        .webp()
        .toBuffer();

      for (const [label, buf, filename, mime] of [
        ['png', PNG, 'photo.png', 'image/png'],
        ['jpeg', jpeg, 'photo.jpg', 'image/jpeg'],
        ['webp', webp, 'photo.webp', 'image/webp'],
      ] as const) {
        const form = new FormData();
        form.set(
          'file',
          new File([new Uint8Array(buf)], filename, { type: mime }),
        );
        form.set('altEn', `Alt EN ${label}`);
        form.set('altDa', `Alt DA ${label}`);
        const res = await assetPost(
          new Request('http://localhost/api/v1/assets', {
            method: 'POST',
            headers: { Authorization: `Bearer ${tokens.writeToken}` },
            body: form,
          }),
        );
        expect(res.status).toBe(201);
        const created = await res.json();
        expect(created.id).toBeGreaterThan(0);
        expect(created.mime).toBe(mime);
        expect(created.altEn).toBe(`Alt EN ${label}`);
        expect(created.altDa).toBe(`Alt DA ${label}`);
        expect(created).not.toHaveProperty('usage');
      }

      const readListRes = await assetListGet(
        makeRequest('GET', '/api/v1/assets', { token: tokens.readToken }),
      );
      expect(readListRes.status).toBe(200);
      const readList = await readListRes.json();
      expect(readList).toHaveLength(3);
      expect(readList[0]).not.toHaveProperty('usage');

      const writeListRes = await assetListGet(
        makeRequest('GET', '/api/v1/assets', { token: tokens.writeToken }),
      );
      expect(writeListRes.status).toBe(200);
      const writeList = await writeListRes.json();
      expect(writeList).toHaveLength(3);
      expect(writeList[0].usage).toEqual({
        projects: [],
        posts: [],
        profileFields: [],
      });

      const targetId = writeList[0].id as number;

      const readOne = await assetGet(
        makeRequest('GET', `/api/v1/assets/${targetId}`, {
          token: tokens.readToken,
        }),
        context(targetId),
      );
      expect(readOne.status).toBe(200);
      expect(await readOne.json()).not.toHaveProperty('usage');

      const writeOne = await assetGet(
        makeRequest('GET', `/api/v1/assets/${targetId}`, {
          token: tokens.writeToken,
        }),
        context(targetId),
      );
      expect(writeOne.status).toBe(200);
      expect((await writeOne.json()).usage).toEqual({
        projects: [],
        posts: [],
        profileFields: [],
      });

      const missingGet = await assetGet(
        makeRequest('GET', '/api/v1/assets/999999', {
          token: tokens.readToken,
        }),
        context(999999),
      );
      expect(missingGet.status).toBe(404);

      const readPostForm = new FormData();
      readPostForm.set('file', new File([new Uint8Array(PNG)], 'r.png'));
      const readPost = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokens.readToken}` },
          body: readPostForm,
        }),
      );
      expect(readPost.status).toBe(403);

      const readPatch = await assetPatch(
        makeRequest('PATCH', `/api/v1/assets/${targetId}`, {
          token: tokens.readToken,
          body: { altEn: 'Nope' },
        }),
        context(targetId),
      );
      expect(readPatch.status).toBe(403);

      const readDelete = await assetDelete(
        makeRequest('DELETE', `/api/v1/assets/${targetId}`, {
          token: tokens.readToken,
        }),
        context(targetId),
      );
      expect(readDelete.status).toBe(403);

      const partialPatch = await assetPatch(
        makeRequest('PATCH', `/api/v1/assets/${targetId}`, {
          token: tokens.writeToken,
          body: { altEn: 'Updated EN' },
        }),
        context(targetId),
      );
      expect(partialPatch.status).toBe(200);
      const patched = await partialPatch.json();
      expect(patched.altEn).toBe('Updated EN');
      expect(patched.altDa).toBe('Alt DA webp');

      const clearPatch = await assetPatch(
        makeRequest('PATCH', `/api/v1/assets/${targetId}`, {
          token: tokens.writeToken,
          body: { altDa: null },
        }),
        context(targetId),
      );
      expect(clearPatch.status).toBe(200);
      expect((await clearPatch.json()).altDa).toBeNull();

      const tooLongPatch = await assetPatch(
        makeRequest('PATCH', `/api/v1/assets/${targetId}`, {
          token: tokens.writeToken,
          body: { altEn: 'a'.repeat(501) },
        }),
        context(targetId),
      );
      expect(tooLongPatch.status).toBe(422);

      // Attach asset to a project so delete returns 409
      const projRes = await projectPost(
        makeRequest('POST', '/api/v1/projects', {
          token: tokens.writeToken,
          body: {
            slug: 'asset-in-use-proj',
            name: 'Asset In Use',
            coverAssetId: targetId,
            translations: { en: { description: 'Uses asset' } },
          },
        }),
      );
      expect(projRes.status).toBe(201);

      const deleteInUse = await assetDelete(
        makeRequest('DELETE', `/api/v1/assets/${targetId}`, {
          token: tokens.writeToken,
        }),
        context(targetId),
      );
      expect(deleteInUse.status).toBe(409);
      expect((await deleteInUse.json()).error.code).toBe('asset_in_use');

      // Delete an unused asset
      const unusedId = writeList[1].id as number;
      const deleteUnused = await assetDelete(
        makeRequest('DELETE', `/api/v1/assets/${unusedId}`, {
          token: tokens.writeToken,
        }),
        context(unusedId),
      );
      expect(deleteUnused.status).toBe(200);
      expect(await deleteUnused.json()).toEqual({ ok: true });
    });
  });

  it('rejects invalid, empty, oversized, and malformed multipart uploads', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();

      const emptyForm = new FormData();
      emptyForm.set('file', new File([], 'empty.png', { type: 'image/png' }));
      const emptyRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokens.writeToken}` },
          body: emptyForm,
        }),
      );
      expect(emptyRes.status).toBe(422);

      const textForm = new FormData();
      textForm.set(
        'file',
        new File([new TextEncoder().encode('not an image')], 'bad.png', {
          type: 'image/png',
        }),
      );
      const badImageRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokens.writeToken}` },
          body: textForm,
        }),
      );
      expect(badImageRes.status).toBe(422);

      const oversizeFileForm = new FormData();
      oversizeFileForm.set(
        'file',
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', {
          type: 'image/png',
        }),
      );
      const oversizeFileRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokens.writeToken}` },
          body: oversizeFileForm,
        }),
      );
      expect(oversizeFileRes.status).toBe(422);

      const bigHeaderRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'multipart/form-data; boundary=abc',
            'Content-Length': String(6 * 1024 * 1024 + 1),
          },
          body: 'small',
        }),
      );
      expect(bigHeaderRes.status).toBe(413);

      const streamRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'multipart/form-data; boundary=abc',
          },
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array(6 * 1024 * 1024 + 1));
              controller.close();
            },
          }),
          duplex: 'half',
        } as RequestInit),
      );
      expect(streamRes.status).toBe(413);

      const malformedRes = await assetPost(
        new Request('http://localhost/api/v1/assets', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokens.writeToken}`,
            'Content-Type': 'multipart/form-data; boundary=abc',
          },
          body: 'not-multipart',
        }),
      );
      expect(malformedRes.status).toBe(422);
    });
  });

  it('requires read auth and returns backup health and recent runs from GET /api/v1/stats/backups', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      process.env.BACKUP_DIR = '/tmp/nonexistent-backup-dir-api-test';
      try {
        const unauth = await backupStatsGet(
          makeRequest('GET', '/api/v1/stats/backups'),
        );
        expect(unauth.status).toBe(401);

        recordBackupRun({
          trigger: 'scheduled',
          filename: 'mainsite-20261222-100000.sqlite',
          sizeBytes: 123,
          sha256: 'abc',
          localStatus: 'ok',
          startedAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });

        const res = await backupStatsGet(
          makeRequest('GET', '/api/v1/stats/backups', {
            token: tokens.readToken,
          }),
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.health).toMatchObject({
          status: 'ok',
          enabled: true,
          localBackupCount: 0,
          staleAfterHours: 36,
        });
        expect(body.runs).toHaveLength(1);
        expect(body.runs[0].filename).toBe('mainsite-20261222-100000.sqlite');
      } finally {
        delete process.env.BACKUP_DIR;
      }
    });
  });
});
