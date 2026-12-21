import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/client';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  insertResourceSample,
  type ResourceSampleInput,
} from '../lib/resources';
import {
  clearStorageStatsCache,
  getResourceStats,
  getStorageStats,
  rangeMs,
  STORAGE_BREAKDOWN_TTL_MS,
  statsRangeSchema,
} from './stats';

const HOUR_MS = 3_600_000;

function sample(ts: number): ResourceSampleInput {
  return {
    ts,
    cpuPercent: 1,
    memoryUsedBytes: 2048,
    memoryLimitBytes: 4096,
    dataUsedBytes: 4096,
    databaseBytes: 2048,
    walBytes: 1024,
    shmBytes: 1024,
    otherDataBytes: 0,
    uptimeSeconds: 100,
    networkIngressBps: 100,
    networkEgressBps: 50,
  };
}

afterEach(() => {
  vi.useRealTimers();
  clearStorageStatsCache();
  resetTestDb();
});

describe('stats service', () => {
  it('filters history to the requested range in newest-first order', async () => {
    await withTestDb(() => {
      vi.useFakeTimers();
      const now = 1_700_000_000_000;
      vi.setSystemTime(now);
      insertResourceSample(sample(now - 25 * HOUR_MS));
      insertResourceSample(sample(now - HOUR_MS));
      insertResourceSample(sample(now));

      const stats = getResourceStats('24h');
      expect(stats.history.map((row) => row.ts)).toEqual([now, now - HOUR_MS]);
      expect(stats.current?.ts).toBe(now);
      expect(stats.storage).not.toBeNull();
    });
  });

  it('caps history at 1000 samples', async () => {
    await withTestDb((db) => {
      vi.useFakeTimers();
      const now = 1_700_000_000_000;
      vi.setSystemTime(now);
      const insert = db.prepare(
        `INSERT INTO resource_samples (ts, cpu_percent) VALUES (?, ?)`,
      );
      const insertMany = db.$client.transaction((count: number) => {
        for (let i = 0; i < count; i += 1) insert.run(now - i * 1000, 1);
      });
      insertMany(1005);

      const stats = getResourceStats('24h');
      expect(stats.history).toHaveLength(1000);
      expect(stats.history[0].ts).toBe(now);
    });
  });

  it('validates ranges with zod and exposes range durations', () => {
    expect(statsRangeSchema.parse('24h')).toBe('24h');
    expect(statsRangeSchema.parse('7d')).toBe('7d');
    expect(statsRangeSchema.parse('30d')).toBe('30d');
    expect(statsRangeSchema.parse(undefined)).toBe('24h');
    expect(statsRangeSchema.safeParse('1y').success).toBe(false);
    expect(rangeMs('24h')).toBe(24 * HOUR_MS);
    expect(rangeMs('7d')).toBe(7 * 24 * HOUR_MS);
    expect(rangeMs('30d')).toBe(30 * 24 * HOUR_MS);
  });

  it('returns storage and volume free space', async () => {
    await withTestDb(() => {
      const stats = getStorageStats();
      expect(stats.storage).not.toBeNull();
      expect(stats.volumeFreeBytes === null || stats.volumeFreeBytes >= 0).toBe(
        true,
      );
    });
  });

  it('caches storage stats for 30 seconds and refreshes after the TTL', async () => {
    await withTestDb(() => {
      vi.useFakeTimers();
      const now = 1_700_000_000_000;
      vi.setSystemTime(now);

      const first = getStorageStats();
      const second = getStorageStats();
      expect(second).toBe(first);

      const resource = getResourceStats('24h');
      expect(resource.storage).toBe(first.storage);
      expect(resource.volumeFreeBytes).toBe(first.volumeFreeBytes);

      vi.setSystemTime(now + STORAGE_BREAKDOWN_TTL_MS + 1000);
      const third = getStorageStats();
      expect(third).not.toBe(first);
    });
  });

  it('uses the current database and returns null-safe storage', async () => {
    await withTestDb(() => {
      getDb();
      expect(getResourceStats('30d').history).toEqual([]);
    });
  });
});
