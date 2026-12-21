import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTestDb } from '../db/test-db';
import { listExperienceAdmin } from '../services/experience';
import { getAdminProfile, updateProfile } from '../services/profile';
import {
  createProject,
  deleteProject,
  listProjectsAdmin,
  updateProject,
} from '../services/projects';
import * as revisionLog from '../services/revision-log';
import { restoreRevision } from '../services/revisions';
import { listSkillsAdmin } from '../services/skills';
import { seedTestContent } from '../test/seed';
import robots from './robots';
import sitemap from './sitemap';

const savedEnv = {
  APP_URL: process.env.APP_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

function restoreEnv(): void {
  if (savedEnv.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = savedEnv.APP_URL;
  if (savedEnv.SESSION_SECRET === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = savedEnv.SESSION_SECRET;
}

beforeEach(() => {
  process.env.APP_URL = 'https://johansen.foo';
  process.env.SESSION_SECRET = 'x'.repeat(32);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreEnv();
});

describe('sitemap', () => {
  it('lists only localized home routes with alternates and latest content timestamp', async () => {
    await withTestDb(async () => {
      seedTestContent();

      const expectedLastmod = [
        getAdminProfile().updatedAt,
        ...listProjectsAdmin().map((project) => project.updatedAt),
        ...listExperienceAdmin().map((entry) => entry.updatedAt),
        ...listSkillsAdmin().map((skill) => skill.updatedAt),
      ]
        .sort()
        .at(-1);
      expect(expectedLastmod).toBeTruthy();

      const entries = await sitemap();
      expect(entries.map((entry) => entry.url)).toEqual([
        'https://johansen.foo/',
        'https://johansen.foo/da',
      ]);
      for (const entry of entries) {
        expect(entry.lastModified).toBe(expectedLastmod);
        expect(entry.alternates?.languages).toEqual({
          en: 'https://johansen.foo/',
          da: 'https://johansen.foo/da',
          'x-default': 'https://johansen.foo/',
        });
      }
    });
  });
});

describe('robots', () => {
  it('allows public routes, disallows private prefixes, and points to sitemap', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    expect(rules).toHaveLength(1);
    expect(rules[0].userAgent).toBe('*');
    expect(rules[0].allow).toBe('/');
    expect(rules[0].disallow).toEqual(['/admin', '/api', '/preview']);
    expect(result.sitemap).toBe('https://johansen.foo/sitemap.xml');
    expect(result.host).toBe('https://johansen.foo');
  });
});

describe('sitemap on an empty database', () => {
  it('still returns localized home entries with a current timestamp', async () => {
    await withTestDb(async () => {
      const entries = await sitemap();
      expect(entries.map((entry) => entry.url)).toEqual([
        'https://johansen.foo/',
        'https://johansen.foo/da',
      ]);
      for (const entry of entries) {
        expect(entry.lastModified).toBeTruthy();
        expect(entry.alternates?.languages).toEqual({
          en: 'https://johansen.foo/',
          da: 'https://johansen.foo/da',
          'x-default': 'https://johansen.foo/',
        });
      }
    });
  });
});

describe('sitemap public-content timestamp', () => {
  it('advances for public transitions and ignores unpublished draft edits', async () => {
    await withTestDb(async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const actor = { type: 'session', id: '1' } as const;
        const t = (iso: string) => {
          vi.setSystemTime(new Date(iso));
          return iso;
        };
        const lastmod = async (): Promise<string> =>
          (await sitemap())[0].lastModified as string;

        t('2026-01-01T00:00:00.000Z');
        updateProfile({ siteName: 'S', name: 'N', handle: 'h' }, actor);
        expect(await lastmod()).toBe('2026-01-01T00:00:00.000Z');

        t('2026-01-01T00:00:01.000Z');
        const pub = createProject(
          {
            slug: 'pub',
            name: 'Pub',
            visibility: 'public',
            published: true,
            translations: { en: { description: 'x' } },
          },
          actor,
        );
        expect(await lastmod()).toBe('2026-01-01T00:00:01.000Z');

        t('2026-01-01T00:00:02.000Z');
        const draft = createProject(
          {
            slug: 'draft',
            name: 'Draft',
            visibility: 'public',
            published: false,
            translations: { en: { description: 'x' } },
          },
          actor,
        );
        expect(await lastmod()).toBe('2026-01-01T00:00:01.000Z');

        t('2026-01-01T00:00:03.000Z');
        updateProject(
          draft.id,
          { translations: { en: { description: 'y' } } },
          actor,
        );
        expect(await lastmod()).toBe('2026-01-01T00:00:01.000Z');

        t('2026-01-01T00:00:04.000Z');
        updateProject(draft.id, { published: true }, actor);
        expect(await lastmod()).toBe('2026-01-01T00:00:04.000Z');

        t('2026-01-01T00:00:05.000Z');
        updateProject(pub.id, { published: false }, actor);
        expect(await lastmod()).toBe('2026-01-01T00:00:05.000Z');

        t('2026-01-01T00:00:06.000Z');
        deleteProject(draft.id, actor);
        expect(await lastmod()).toBe('2026-01-01T00:00:06.000Z');

        const delRev = revisionLog.listRevisions({
          entityType: 'project',
          entityId: draft.id,
        })[0];
        t('2026-01-01T00:00:07.000Z');
        restoreRevision(delRev.id, actor);
        expect(await lastmod()).toBe('2026-01-01T00:00:07.000Z');
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('latestPublicRevisionAt', () => {
  it('returns the latest published revision and ignores unpublished or malformed snapshots', async () => {
    await withTestDb(async (db) => {
      const insert = db.prepare(
        `INSERT INTO revisions (entity_type, entity_id, snapshot, actor_type, actor_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const insertRevision = (snapshot: string, createdAt: string): void => {
        insert.run('project', 1, snapshot, 'session', '1', createdAt);
      };
      insertRevision(
        JSON.stringify({ entity: { published: true } }),
        '2026-01-01T00:00:02.000Z',
      );
      insertRevision(
        JSON.stringify({ entity: { published: false } }),
        '2026-01-01T00:00:05.000Z',
      );
      insertRevision('{malformed', '2026-01-01T00:00:06.000Z');
      expect(revisionLog.latestPublicRevisionAt()).toBe(
        '2026-01-01T00:00:02.000Z',
      );
    });
  });

  it('combines entity updates with the latest public revision without listing revisions', async () => {
    await withTestDb(async (db) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const actor = { type: 'session', id: '1' } as const;
        vi.setSystemTime(new Date('2026-02-01T00:00:00.000Z'));
        updateProfile({ siteName: 'S', name: 'N', handle: 'h' }, actor);

        const insert = db.prepare(
          `INSERT INTO revisions (entity_type, entity_id, snapshot, actor_type, actor_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        );
        insert.run(
          'project',
          1,
          JSON.stringify({ entity: { published: true } }),
          'session',
          '1',
          '2026-03-01T00:00:00.000Z',
        );
        insert.run(
          'project',
          2,
          JSON.stringify({ entity: { published: false } }),
          'session',
          '1',
          '2026-04-01T00:00:00.000Z',
        );
        insert.run(
          'project',
          3,
          '{malformed',
          'session',
          '1',
          '2026-05-01T00:00:00.000Z',
        );

        const listSpy = vi.spyOn(revisionLog, 'listRevisions');
        expect(revisionLog.latestPublicRevisionAt()).toBe(
          '2026-03-01T00:00:00.000Z',
        );
        expect((await sitemap())[0].lastModified).toBe(
          '2026-03-01T00:00:00.000Z',
        );

        vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
        updateProfile({ siteName: 'S2', name: 'N', handle: 'h' }, actor);
        expect((await sitemap())[0].lastModified).toBe(
          '2026-06-01T00:00:00.000Z',
        );
        expect(listSpy).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
