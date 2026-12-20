import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';

afterEach(() => resetTestDb());

function runSeed(dbPath: string): string {
  return execFileSync('node', ['scripts/seed.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_PATH: dbPath },
    encoding: 'utf8',
  });
}

function count(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  table: string,
) {
  return (
    db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
      count: number;
    }
  ).count;
}

describe('seed', () => {
  it('seeds profile, 4 socials, 9 projects, 8 roles, 30 skills with EN+DA', async () => {
    await withTestDb((db) => {
      runSeed(process.env.DATABASE_PATH!);

      expect(count(db, 'profile')).toBe(1);
      expect(count(db, 'profile_translations')).toBe(2);
      expect(count(db, 'socials')).toBe(4);
      expect(count(db, 'projects')).toBe(9);
      expect(count(db, 'project_translations')).toBe(18);
      // Live /me and home currently list 30 skills and 8 roles.
      expect(count(db, 'experience')).toBe(8);
      expect(count(db, 'experience_translations')).toBe(16);
      expect(count(db, 'skills')).toBe(30);
      expect(count(db, 'skill_translations')).toBe(60);
      expect(count(db, 'admin_users')).toBe(0);
      expect(count(db, 'revisions')).toBe(0);

      const profile = db
        .prepare('SELECT dob, handle, site_name FROM profile')
        .get() as { dob: string; handle: string; site_name: string };
      expect(profile).toEqual({
        dob: '1980-08-13',
        handle: 'mojoaar',
        site_name: 'johansen.foo',
      });

      const homelab = db
        .prepare("SELECT url, visibility FROM projects WHERE slug = 'homelab'")
        .get() as { url: string | null; visibility: string };
      expect(homelab).toEqual({ url: null, visibility: 'private' });

      const urls = db
        .prepare('SELECT url FROM projects ORDER BY sort_order')
        .all() as { url: string | null }[];
      expect(urls.map((row) => row.url)).toEqual([
        'https://github.com/mojoaar/atlascmdb',
        'https://github.com/mojoaar/clutch',
        'https://echo.johansen.foo',
        null,
        'https://github.com/mojoaar/icloud-mailflow',
        'https://ignite.johansen.foo',
        'https://github.com/mojoaar/kanzo',
        'https://krypt.johansen.foo',
        'https://mindmatrix.johansen.foo',
      ]);

      const current = db
        .prepare(
          'SELECT start_date, end_date FROM experience ORDER BY sort_order LIMIT 1',
        )
        .get() as { start_date: string; end_date: string | null };
      expect(current.end_date).toBeNull();
    });
  });

  it('is idempotent when profile exists', async () => {
    await withTestDb((db) => {
      const dbPath = process.env.DATABASE_PATH!;
      runSeed(dbPath);
      db.prepare("UPDATE profile SET name = 'Changed'").run();
      const second = runSeed(dbPath);
      expect(second).toContain('seed skipped: profile exists');
      expect(count(db, 'profile')).toBe(1);
      expect(count(db, 'projects')).toBe(9);
      expect(count(db, 'experience')).toBe(8);
      expect(count(db, 'skills')).toBe(30);
      const profile = db.prepare('SELECT name FROM profile').get() as {
        name: string;
      };
      expect(profile.name).toBe('Changed');
    });
  });

  it('contains Danish bio and project descriptions distinct from English', async () => {
    await withTestDb((db) => {
      runSeed(process.env.DATABASE_PATH!);
      const en = db
        .prepare("SELECT bio FROM profile_translations WHERE locale = 'en'")
        .get() as { bio: string | null };
      const da = db
        .prepare("SELECT bio FROM profile_translations WHERE locale = 'da'")
        .get() as { bio: string | null };
      expect(en.bio).toBeTruthy();
      expect(da.bio).toBeTruthy();
      expect(da.bio).not.toBe(en.bio);

      const projects = db
        .prepare(
          `SELECT p.id,
             (SELECT description FROM project_translations WHERE project_id = p.id AND locale = 'en') AS en,
             (SELECT description FROM project_translations WHERE project_id = p.id AND locale = 'da') AS da
           FROM projects p`,
        )
        .all() as { id: number; en: string | null; da: string | null }[];
      expect(projects).toHaveLength(9);
      for (const project of projects) {
        expect(project.en).toBeTruthy();
        expect(project.da).toBeTruthy();
        expect(project.da).not.toBe(project.en);
      }
    });
  });
});
