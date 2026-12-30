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
  it('seeds profile, 4 socials, 12 projects, 8 roles, 36 skills, 2 services with EN+DA', async () => {
    await withTestDb((db) => {
      const output = runSeed(process.env.DATABASE_PATH!);
      expect(output).toContain(
        'seed: inserted profile, 12 projects, 8 experience, 36 skills, 2 services',
      );

      expect(count(db, 'profile')).toBe(1);
      expect(count(db, 'profile_translations')).toBe(2);
      expect(count(db, 'socials')).toBe(4);
      expect(count(db, 'projects')).toBe(12);
      expect(count(db, 'project_translations')).toBe(24);
      // Live /me and home currently list 36 skills and 8 roles.
      expect(count(db, 'experience')).toBe(8);
      expect(count(db, 'experience_translations')).toBe(16);
      expect(count(db, 'skills')).toBe(36);
      expect(count(db, 'skill_translations')).toBe(72);
      expect(count(db, 'services')).toBe(2);
      expect(count(db, 'service_translations')).toBe(4);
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

      const footers = db
        .prepare(
          'SELECT locale, footer FROM profile_translations ORDER BY locale',
        )
        .all() as { locale: string; footer: string | null }[];
      expect(footers).toEqual([
        { locale: 'da', footer: null },
        { locale: 'en', footer: null },
      ]);

      const urls = db
        .prepare('SELECT url FROM projects ORDER BY sort_order')
        .all() as { url: string | null }[];
      expect(urls.map((row) => row.url)).toEqual([
        'https://github.com/mojoaar/atlascmdb',
        'https://github.com/mojoaar/clutch',
        'https://echo.johansen.foo',
        'https://github.com/mojoaar/hucore',
        'https://github.com/mojoaar/icloud-mailflow',
        'https://kilder.johansen.foo',
        'https://johansen.foo',
        'https://mindmatrix.johansen.foo',
        'https://github.com/mojoaar/pillar',
        'https://github.com/mojoaar/rimfrost',
        'https://github.com/mojoaar/rtop',
        'https://github.com/mojoaar/sigrun',
      ]);

      const echoRepo = db
        .prepare("SELECT repo_url FROM projects WHERE slug = 'echo'")
        .get() as { repo_url: string | null };
      expect(echoRepo.repo_url).toBe('https://github.com/mojoaar/echo');
      const mindmatrixRepo = db
        .prepare("SELECT repo_url FROM projects WHERE slug = 'mindmatrix'")
        .get() as { repo_url: string | null };
      expect(mindmatrixRepo.repo_url).toBe(
        'https://github.com/mojoaar/mindmatrix',
      );

      const current = db
        .prepare(
          'SELECT start_date, end_date FROM experience ORDER BY sort_order LIMIT 1',
        )
        .get() as { start_date: string; end_date: string | null };
      expect(current.end_date).toBeNull();

      const descriptions = db
        .prepare(
          'SELECT COUNT(*) AS count FROM experience_translations WHERE description IS NOT NULL',
        )
        .get() as { count: number };
      expect(descriptions.count).toBe(16);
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
      expect(count(db, 'projects')).toBe(12);
      expect(count(db, 'experience')).toBe(8);
      expect(count(db, 'skills')).toBe(36);
      expect(count(db, 'services')).toBe(2);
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
      expect(projects).toHaveLength(12);
      for (const project of projects) {
        expect(project.en).toBeTruthy();
        expect(project.da).toBeTruthy();
        expect(project.da).not.toBe(project.en);
      }
    });
  });
});
