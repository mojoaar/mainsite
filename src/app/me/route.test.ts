import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../../db/test-db';
import { createAsset } from '../../services/media';
import { createProject } from '../../services/projects';
import content from '../../seed/content.json';
import { seedTestContent } from '../../test/seed';
import { GET } from './route';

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

afterEach(() => resetTestDb());

describe('GET /me', () => {
  it('returns the exact /me contract in English by default', async () => {
    await withTestDb(async () => {
      seedTestContent();
      const res = await GET(new Request('http://localhost/me'));
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      expect(res.headers.get('cache-control')).toBe('no-store');
      const body = await res.json();
      expect(Object.keys(body)).toEqual([
        'name',
        'handle',
        'location',
        'dob',
        'bio',
        'skills',
        'social',
        'projects',
      ]);
      expect(Object.keys(body.social)).toEqual([
        'bluesky',
        'linkedin',
        'mastodon',
        'github',
      ]);
      expect(body.projects).toHaveLength(12);
      expect(
        body.projects.find((p: { name: string }) => p.name === 'rtop').url,
      ).toBe('https://github.com/mojoaar/rtop');
      expect(Object.keys(body.projects[0])).toEqual([
        'name',
        'url',
        'description',
      ]);
      expect(body.name).toBe(content.profile.name);
      expect(body.handle).toBe(content.profile.handle);
      expect(body.dob).toBe(content.profile.dob);
      expect(body.bio).toBe(content.profileTranslations.en.bio);
      expect(body.projects[0].description).toBe(
        content.projects[0].description.en,
      );
      expect(body.skills).toHaveLength(36);
      expect(body.skills).toContain('ESM / ITIL');
      expect(body.skills).toContain('Automation');
      expect(body.social.github).toBe(
        content.socials.find((social) => social.platform === 'github')?.url,
      );
    });
  });

  it('returns Danish for ?lang=da and Accept-Language: da', async () => {
    await withTestDb(async () => {
      seedTestContent();
      for (const request of [
        new Request('http://localhost/me?lang=da'),
        new Request('http://localhost/me', {
          headers: { 'Accept-Language': 'da-DK,da;q=0.9,en;q=0.8' },
        }),
      ]) {
        const res = await GET(request);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.bio).toBe(content.profileTranslations.da.bio);
        expect(body.location).toBe(content.profileTranslations.da.location);
        expect(body.projects[0].description).toBe(
          content.projects[0].description.da,
        );
        expect(body.skills).toContain('Automatisering');
        expect(body.skills).toContain('Ledelse');
      }
    });
  });

  it('excludes unpublished projects from /me', async () => {
    await withTestDb(async (db) => {
      seedTestContent();
      db.prepare(
        "UPDATE projects SET published = 0 WHERE slug = 'pillar'",
      ).run();
      const res = await GET(new Request('http://localhost/me'));
      const body = await res.json();
      expect(body.projects).toHaveLength(11);
      expect(
        body.projects.some((p: { name: string }) => p.name === 'pillar'),
      ).toBe(false);
    });
  });

  it('keeps the exact project keys when a project has a cover image', async () => {
    await withTestDb(async () => {
      seedTestContent();
      const asset = await createAsset({
        filename: 'cover.png',
        data: PNG,
        altEn: 'Cover alt',
      });
      createProject(
        {
          slug: 'cover-project',
          name: 'Cover Project',
          url: 'https://example.test/cover',
          visibility: 'public',
          published: true,
          coverAssetId: asset.id,
          translations: { en: { description: 'Cover EN' } },
        },
        { type: 'seed', id: 'seed' },
      );
      const res = await GET(new Request('http://localhost/me'));
      expect(res.status).toBe(200);
      const body = await res.json();
      const project = body.projects.find(
        (p: { name: string }) => p.name === 'Cover Project',
      );
      expect(project).toEqual({
        name: 'Cover Project',
        url: 'https://example.test/cover',
        description: 'Cover EN',
      });
      expect(Object.keys(project)).toEqual(['name', 'url', 'description']);
    });
  });

  it('serves the contract from an empty migrated database without throwing', async () => {
    await withTestDb(async () => {
      const res = await GET(new Request('http://localhost/me'));
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      const body = await res.json();
      expect(Object.keys(body)).toEqual([
        'name',
        'handle',
        'location',
        'dob',
        'bio',
        'skills',
        'social',
        'projects',
      ]);
      expect(body.name).toBe('Site Owner');
      expect(body.handle).toBe('admin');
      expect(body.dob).toBeNull();
      expect(body.skills).toEqual([]);
      expect(body.projects).toEqual([]);
      expect(body.social).toEqual({
        bluesky: null,
        linkedin: null,
        mastodon: null,
        github: null,
      });
    });
  });
});
