import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withTestDb } from '../db/test-db';
import { listExperienceAdmin } from '../services/experience';
import { getAdminProfile } from '../services/profile';
import { listProjectsAdmin } from '../services/projects';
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
