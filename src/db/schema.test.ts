import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from './test-db';

afterEach(() => resetTestDb());

describe('database', () => {
  it('opts into WAL, foreign keys, and applies all tables', async () => {
    await withTestDb((db) => {
      expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      const names = (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all() as { name: string }[]
      ).map((r) => r.name);
      for (const table of [
        'profile',
        'profile_translations',
        'socials',
        'projects',
        'assets',
        'asset_variants',
        'project_translations',
        'experience',
        'experience_translations',
        'skills',
        'skill_translations',
        'services',
        'service_translations',
        'contact_messages',
        'revisions',
        'admin_users',
        'recovery_codes',
        'sessions',
        'api_tokens',
        'github_cache',
        'resource_samples',
        'backup_runs',
        'rate_limits',
        'posts',
        'post_translations',
        'comments',
        'post_shares',
        'social_accounts',
      ]) {
        expect(names).toContain(table);
      }
      const indexes = (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type='index'")
          .all() as { name: string }[]
      ).map((r) => r.name);
      expect(indexes).toContain('idx_resource_samples_ts');
      expect(indexes).toContain('idx_asset_variants_asset_variant');
      expect(indexes).toContain('idx_rate_limits_reset_at');
      expect(indexes).toContain('idx_comments_post_created');
      expect(indexes).toContain('idx_post_shares_post_network');
    });
  });
  it('enforces unique project slug and foreign keys', async () => {
    await withTestDb((db) => {
      db.prepare(
        "INSERT INTO projects (slug, name, visibility, sort_order, published, created_at, updated_at) VALUES ('a','A','public',0,1,'t','t')",
      ).run();
      expect(() =>
        db
          .prepare(
            "INSERT INTO projects (slug, name, visibility, sort_order, published, created_at, updated_at) VALUES ('a','B','public',1,1,'t','t')",
          )
          .run(),
      ).toThrow();
      expect(() =>
        db
          .prepare(
            "INSERT INTO project_translations (project_id, locale, description) VALUES (999,'en','x')",
          )
          .run(),
      ).toThrow();
    });
  });
});
