import { z } from 'zod';
import { getDb, type Db } from '../db/client';
import { getEnv } from '../lib/env';
import {
  dataVolumeFreeBytes,
  getResourceSamplerStatus,
  type ResourceSampleInput,
  type ResourceSamplerStatus,
} from '../lib/resources';
import {
  readStorageBreakdown,
  type StorageBreakdown,
} from '../lib/sqlite-breakdown';

export const statsRangeSchema = z.enum(['24h', '7d', '30d']).default('24h');

export type StatsRange = z.infer<typeof statsRangeSchema>;

export type ResourceRow = ResourceSampleInput;

export interface ResourceStats {
  current: ResourceRow | null;
  sampler: ResourceSamplerStatus;
  history: ResourceRow[];
  storage: StorageBreakdown | null;
  volumeFreeBytes: number | null;
}

const RANGE_MS: Record<StatsRange, number> = {
  '24h': 24 * 3_600_000,
  '7d': 7 * 24 * 3_600_000,
  '30d': 30 * 24 * 3_600_000,
};

export const STORAGE_BREAKDOWN_TTL_MS = 30_000;

interface StorageStats {
  storage: StorageBreakdown | null;
  volumeFreeBytes: number | null;
}

let storageCache: {
  dbPath: string;
  expiresAt: number;
  value: StorageStats;
} | null = null;

export function clearStorageStatsCache(): void {
  storageCache = null;
}

function cachedStorageStats(db: Db, dbPath: string): StorageStats {
  const now = Date.now();
  if (
    storageCache &&
    storageCache.dbPath === dbPath &&
    now < storageCache.expiresAt
  ) {
    return storageCache.value;
  }
  const value: StorageStats = {
    storage: readStorageBreakdown(db),
    volumeFreeBytes: dataVolumeFreeBytes(),
  };
  storageCache = {
    dbPath,
    expiresAt: now + STORAGE_BREAKDOWN_TTL_MS,
    value,
  };
  return value;
}

export function rangeMs(range: StatsRange): number {
  return RANGE_MS[range];
}

export function containerTimezone(): string {
  const configured = process.env.TZ?.trim();
  if (!configured) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: configured }).format();
    return configured;
  } catch {
    return 'UTC';
  }
}

const SELECT_COLUMNS = `ts,
  cpu_percent AS cpuPercent,
  memory_used_bytes AS memoryUsedBytes,
  memory_limit_bytes AS memoryLimitBytes,
  data_used_bytes AS dataUsedBytes,
  database_bytes AS databaseBytes,
  wal_bytes AS walBytes,
  shm_bytes AS shmBytes,
  other_data_bytes AS otherDataBytes,
  uptime_seconds AS uptimeSeconds,
  network_ingress_bps AS networkIngressBps,
  network_egress_bps AS networkEgressBps`;

export function getStorageStats(): StorageStats {
  const db = getDb();
  return cachedStorageStats(db, getEnv().DATABASE_PATH);
}

export function getResourceStats(range: StatsRange): ResourceStats {
  const now = Date.now();
  const db = getDb();
  const storageStats = cachedStorageStats(db, getEnv().DATABASE_PATH);
  const current =
    (db
      .prepare(
        `SELECT ${SELECT_COLUMNS} FROM resource_samples ORDER BY ts DESC LIMIT 1`,
      )
      .get() as ResourceRow | undefined) ?? null;
  const history = db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM resource_samples
       WHERE ts >= ? AND ts <= ?
       ORDER BY ts DESC LIMIT 1000`,
    )
    .all(now - rangeMs(range), now) as ResourceRow[];
  return {
    current,
    sampler: getResourceSamplerStatus(),
    history,
    storage: storageStats.storage,
    volumeFreeBytes: storageStats.volumeFreeBytes,
  };
}
