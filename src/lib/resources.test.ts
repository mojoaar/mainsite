import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getDb } from '../db/client';
import { runMigrations } from '../db/migrate';
import {
  dataVolumeFreeBytes,
  getResourceSamplerStatus,
  insertResourceSample,
  pruneResourceSamples,
  readResourceSample,
  startResourceSampler,
  stopResourceSampler,
  type ResourceSampleInput,
} from './resources';

const DAY_MS = 86_400_000;
const FIVE_MINUTES_MS = 300_000;
const ENV_KEYS = [
  'DATABASE_PATH',
  'RESOURCE_CGROUP_PATH',
  'RESOURCE_DATA_PATH',
  'RESOURCE_NET_PATH',
  'SESSION_SECRET',
  'TZ',
] as const;

let root: string;
let dataPath: string;
let cgroupPath: string;
let netPath: string;
let dbPath: string;
let savedEnv: Record<string, string | undefined>;

function setFile(path: string, value: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}

function emptySample(ts: number): ResourceSampleInput {
  return {
    ts,
    cpuPercent: null,
    memoryUsedBytes: null,
    memoryLimitBytes: null,
    dataUsedBytes: null,
    databaseBytes: null,
    walBytes: null,
    shmBytes: null,
    otherDataBytes: null,
    uptimeSeconds: null,
    networkIngressBps: null,
    networkEgressBps: null,
  };
}

function netDev(eth0Rx: number, eth0Tx: number, lo = 999_999_999): string {
  return [
    'Inter-|   Receive                                                |  Transmit',
    ' face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed',
    `    lo: ${lo} 1 0 0 0 0 0 0 ${lo} 1 0 0 0 0 0 0`,
    `  eth0: ${eth0Rx} 1000 0 0 0 0 0 0 ${eth0Tx} 500 0 0 0 0 0 0`,
    '',
  ].join('\n');
}

beforeEach(() => {
  stopResourceSampler();
  closeDb();
  savedEnv = {};
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
  root = mkdtempSync(join(tmpdir(), 'mainsite-resources-'));
  dataPath = join(root, 'data');
  cgroupPath = join(root, 'cgroup');
  netPath = join(root, 'net', 'dev');
  dbPath = join(root, 'database.sqlite');
  mkdirSync(dataPath, { recursive: true });
  mkdirSync(cgroupPath, { recursive: true });
  process.env.DATABASE_PATH = dbPath;
  process.env.RESOURCE_CGROUP_PATH = cgroupPath;
  process.env.RESOURCE_DATA_PATH = dataPath;
  process.env.RESOURCE_NET_PATH = netPath;
  process.env.SESSION_SECRET = 'test-session-secret'.padEnd(32, 'x');
  process.env.TZ = 'UTC';
  vi.stubEnv('NODE_ENV', '');
  runMigrations(getDb());
});

afterEach(() => {
  stopResourceSampler();
  closeDb();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  rmSync(root, { recursive: true, force: true });
});

describe('resource measurements', () => {
  it('reads cgroup v2 memory and computes CPU percent from a usage delta', () => {
    setFile(join(cgroupPath, 'cpu.stat'), 'usage_usec 1000000\n');
    setFile(join(cgroupPath, 'cpu.max'), '50000 100000\n');
    setFile(join(cgroupPath, 'memory.current'), '2048\n');
    setFile(join(cgroupPath, 'memory.max'), '4096\n');

    const first = readResourceSample(1000);
    expect(first.cpuPercent).toBeNull();
    expect(first.memoryUsedBytes).toBe(2048);
    expect(first.memoryLimitBytes).toBe(4096);

    setFile(join(cgroupPath, 'cpu.stat'), 'usage_usec 1500000\n');
    const second = readResourceSample(2000);
    expect(second.cpuPercent).toBe(100);
  });

  it('handles cgroup v2 cpu.max "max" with a finite non-negative percent', () => {
    setFile(join(cgroupPath, 'cpu.stat'), 'usage_usec 1000000\n');
    setFile(join(cgroupPath, 'cpu.max'), 'max 100000\n');

    expect(readResourceSample(1000).cpuPercent).toBeNull();
    setFile(join(cgroupPath, 'cpu.stat'), 'usage_usec 1500000\n');
    const second = readResourceSample(2000);
    expect(second.cpuPercent).not.toBeNull();
    expect(Number.isFinite(second.cpuPercent as number)).toBe(true);
    expect(second.cpuPercent as number).toBeGreaterThanOrEqual(0);
  });

  it('handles cgroup v1 negative quota with positive period and cpuacct usage', () => {
    const v1 = join(root, 'cgroup-v1');
    process.env.RESOURCE_CGROUP_PATH = v1;
    setFile(join(v1, 'cpuacct', 'cpuacct.usage'), '1000000\n');
    setFile(join(v1, 'cpu', 'cpu.cfs_quota_us'), '-1\n');
    setFile(join(v1, 'cpu', 'cpu.cfs_period_us'), '100000\n');

    expect(readResourceSample(1000).cpuPercent).toBeNull();
    setFile(join(v1, 'cpuacct', 'cpuacct.usage'), '2000000\n');
    const second = readResourceSample(2000);
    expect(second.cpuPercent).not.toBeNull();
    expect(Number.isFinite(second.cpuPercent as number)).toBe(true);
    expect(second.cpuPercent as number).toBeGreaterThanOrEqual(0);
  });

  it('falls back to cgroup v1 memory files', () => {
    setFile(join(cgroupPath, 'memory', 'memory.usage_in_bytes'), '2048\n');
    setFile(join(cgroupPath, 'memory', 'memory.limit_in_bytes'), '8192\n');

    const sample = readResourceSample(1000);
    expect(sample.memoryUsedBytes).toBe(2048);
    expect(sample.memoryLimitBytes).toBe(8192);
  });

  it('returns nulls without throwing when cgroup and network paths are missing', () => {
    process.env.RESOURCE_CGROUP_PATH = join(root, 'missing-cgroup');
    process.env.RESOURCE_NET_PATH = join(root, 'missing-net');

    const sample = readResourceSample(1000);
    expect(sample.cpuPercent).toBeNull();
    expect(sample.memoryUsedBytes).toBeNull();
    expect(sample.memoryLimitBytes).toBeNull();
    expect(sample.networkIngressBps).toBeNull();
    expect(sample.networkEgressBps).toBeNull();
  });

  it('computes /proc/net/dev rates for non-loopback interfaces and ignores resets', () => {
    setFile(netPath, netDev(1_000_000, 500_000));
    const first = readResourceSample(1000);
    expect(first.networkIngressBps).toBeNull();
    expect(first.networkEgressBps).toBeNull();

    setFile(netPath, netDev(7_000_000, 3_500_000, 1));
    const second = readResourceSample(2000);
    expect(second.networkIngressBps).toBe(6_000_000);
    expect(second.networkEgressBps).toBe(3_000_000);

    setFile(netPath, netDev(100, 50));
    const reset = readResourceSample(3000);
    expect(reset.networkIngressBps).toBeNull();
    expect(reset.networkEgressBps).toBeNull();
  });

  it('measures DB, WAL, SHM, other data and volume free space', () => {
    closeDb();
    const measured = join(root, 'measured-data');
    mkdirSync(join(measured, 'nested'), { recursive: true });
    const databasePath = join(measured, 'site.db');
    writeFileSync(databasePath, 'database');
    writeFileSync(`${databasePath}-wal`, 'wal');
    writeFileSync(`${databasePath}-shm`, 'shm');
    writeFileSync(join(measured, 'nested', 'other.bin'), 'other');
    process.env.RESOURCE_DATA_PATH = measured;
    process.env.DATABASE_PATH = databasePath;

    const sample = readResourceSample(1000);
    expect(sample.databaseBytes).toBe(8);
    expect(sample.walBytes).toBe(3);
    expect(sample.shmBytes).toBe(3);
    expect(sample.dataUsedBytes).toBe(19);
    expect(sample.otherDataBytes).toBe(5);
    expect(dataVolumeFreeBytes()).toBeGreaterThanOrEqual(0);
  });

  it('reports unavailable root and database and zero sidecars when /data is missing', () => {
    closeDb();
    const missing = join(root, 'missing-data');
    process.env.RESOURCE_DATA_PATH = missing;
    process.env.DATABASE_PATH = join(missing, 'site.db');

    const sample = readResourceSample(1000);
    expect(sample.dataUsedBytes).toBeNull();
    expect(sample.databaseBytes).toBeNull();
    expect(sample.walBytes).toBe(0);
    expect(sample.shmBytes).toBe(0);
    expect(sample.otherDataBytes).toBeNull();
    expect(dataVolumeFreeBytes()).toBeNull();
  });

  it('reports the database size and zero for absent WAL/SHM sidecars', () => {
    closeDb();
    const measured = join(root, 'measured-sidecars');
    mkdirSync(measured, { recursive: true });
    const databasePath = join(measured, 'site.db');
    writeFileSync(databasePath, 'database');
    process.env.RESOURCE_DATA_PATH = measured;
    process.env.DATABASE_PATH = databasePath;

    const sample = readResourceSample(1000);
    expect(sample.databaseBytes).toBe(8);
    expect(sample.walBytes).toBe(0);
    expect(sample.shmBytes).toBe(0);
    expect(sample.dataUsedBytes).toBe(8);
    expect(sample.otherDataBytes).toBe(0);
  });
});

describe('resource retention and sampler lifecycle', () => {
  it('prunes samples older than 30 days only', () => {
    const now = Date.now();
    insertResourceSample(emptySample(now - 30 * DAY_MS - 1));
    insertResourceSample(emptySample(now - 30 * DAY_MS));
    insertResourceSample(emptySample(now));

    expect(pruneResourceSamples(now)).toBe(1);
    const rows = getDb()
      .prepare('SELECT ts FROM resource_samples ORDER BY ts ASC')
      .all() as Array<{ ts: number }>;
    expect(rows).toEqual([{ ts: now - 30 * DAY_MS }, { ts: now }]);
  });

  it('does not start in test mode', () => {
    vi.stubEnv('NODE_ENV', 'test');
    expect(startResourceSampler()).toBeNull();
    expect(getResourceSamplerStatus()).toMatchObject({
      enabled: false,
      running: false,
    });
  });

  it('starts with an initial sample, samples every five minutes, and rejects duplicates', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);

    const cleanup = startResourceSampler();
    expect(cleanup).toEqual(expect.any(Function));
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 1 });
    expect(startResourceSampler()).toBeNull();
    expect(getResourceSamplerStatus()).toEqual({
      enabled: true,
      running: true,
      lastSuccessTs: 1_700_000_000_000,
      lastError: null,
    });

    vi.advanceTimersByTime(FIVE_MINUTES_MS - 1);
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 1 });
    vi.advanceTimersByTime(1);
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 2 });

    stopResourceSampler();
    vi.advanceTimersByTime(FIVE_MINUTES_MS);
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 2 });
  });

  it('shares sampler state across separately evaluated module instances', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);

    startResourceSampler();
    vi.resetModules();
    const secondCopy = await import('./resources');

    expect(secondCopy.getResourceSamplerStatus()).toEqual({
      enabled: true,
      running: true,
      lastSuccessTs: 1_700_000_000_000,
      lastError: null,
    });
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 1 });
    expect(secondCopy.startResourceSampler()).toBeNull();

    secondCopy.stopResourceSampler();
    vi.advanceTimersByTime(FIVE_MINUTES_MS);
    expect(
      getDb().prepare('SELECT COUNT(*) AS count FROM resource_samples').get(),
    ).toEqual({ count: 1 });
  });
});
