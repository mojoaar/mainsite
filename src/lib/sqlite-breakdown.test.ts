import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import { readStorageBreakdown } from './sqlite-breakdown';

afterEach(() => resetTestDb());

describe('readStorageBreakdown', () => {
  it('returns page stats and dbstat items including tables and indexes', async () => {
    await withTestDb((db) => {
      const breakdown = readStorageBreakdown(db);
      expect(breakdown).not.toBeNull();
      expect(breakdown!.pageSize).toBeGreaterThan(0);
      expect(breakdown!.fileBytes).toBeGreaterThan(0);
      const names = breakdown!.items.map((item) => item.name);
      expect(names).toContain('projects');
      expect(names).toContain('idx_resource_samples_ts');
      expect(
        breakdown!.items.find((item) => item.name === 'projects')?.kind,
      ).toBe('table');
      expect(
        breakdown!.items.find((item) => item.name === 'idx_resource_samples_ts')
          ?.kind,
      ).toBe('index');
      // Unique indexes are named like `projects_slug_unique`, not `idx_*`.
      expect(
        breakdown!.items.find((item) => item.name === 'projects_slug_unique')
          ?.kind,
      ).toBe('index');
      expect(
        breakdown!.items.find(
          (item) => item.name === 'sessions_token_hash_unique',
        )?.kind,
      ).toBe('index');
    });
  });

  it('returns null for a closed database', async () => {
    await withTestDb((db) => {
      db.close();
      expect(readStorageBreakdown(db)).toBeNull();
    });
  });
});
