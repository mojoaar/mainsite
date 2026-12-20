import {
  readdirSync,
  readFileSync,
  realpathSync,
  statfsSync,
  statSync,
} from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { getDb } from '../db/client';

const FIVE_MINUTES_MS = 300_000;
const RESOURCE_RETENTION_MS = 30 * 86_400_000;

export interface ResourceSampleInput {
  ts: number;
  cpuPercent: number | null;
  memoryUsedBytes: number | null;
  memoryLimitBytes: number | null;
  dataUsedBytes: number | null;
  databaseBytes: number | null;
  walBytes: number | null;
  shmBytes: number | null;
  otherDataBytes: number | null;
  uptimeSeconds: number | null;
  networkIngressBps: number | null;
  networkEgressBps: number | null;
}

export interface ResourceSamplerStatus {
  enabled: boolean;
  running: boolean;
  lastSuccessTs: number | null;
  lastError: string | null;
}

interface CpuSample {
  path: string;
  usage: number;
  nowMs: number;
}

interface NetworkSample {
  path: string;
  rxBytes: number;
  txBytes: number;
  nowMs: number;
}

interface SamplerState {
  timer: ReturnType<typeof setInterval> | null;
  lastCpuSample: CpuSample | null;
  lastNetworkSample: NetworkSample | null;
  lastSuccessTs: number | null;
  lastError: string | null;
}

// Standalone builds can evaluate this module once per route bundle; keep the
// timer and sample state on globalThis so duplicate timers never start.
const globalSampler = globalThis as typeof globalThis & {
  __mainsiteResourceSampler?: SamplerState;
};
const sampler: SamplerState = (globalSampler.__mainsiteResourceSampler ??= {
  timer: null,
  lastCpuSample: null,
  lastNetworkSample: null,
  lastSuccessTs: null,
  lastError: null,
});

function samplerEnabled(): boolean {
  return process.env.NODE_ENV !== 'test';
}

function readNumber(path: string): number | null {
  try {
    const value = Number.parseInt(readFileSync(path, 'utf8').trim(), 10);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

function cgroupPath(): string {
  return process.env.RESOURCE_CGROUP_PATH ?? '/sys/fs/cgroup';
}

function memoryMeasurement(): Pick<
  ResourceSampleInput,
  'memoryUsedBytes' | 'memoryLimitBytes'
> {
  const root = cgroupPath();
  const v2Used = readNumber(join(root, 'memory.current'));
  let v2LimitRaw: string | null = null;
  try {
    v2LimitRaw = readFileSync(join(root, 'memory.max'), 'utf8').trim();
  } catch {
    v2LimitRaw = null;
  }
  if (v2Used !== null || v2LimitRaw !== null) {
    const limit =
      v2LimitRaw && v2LimitRaw !== 'max'
        ? Number.parseInt(v2LimitRaw, 10)
        : null;
    return {
      memoryUsedBytes: v2Used,
      memoryLimitBytes:
        Number.isSafeInteger(limit) && (limit as number) >= 0 ? limit : null,
    };
  }
  return {
    memoryUsedBytes: readNumber(join(root, 'memory', 'memory.usage_in_bytes')),
    memoryLimitBytes: readNumber(join(root, 'memory', 'memory.limit_in_bytes')),
  };
}

function cpuMeasurement(nowMs: number): number | null {
  const root = cgroupPath();
  let usage: number | null = null;
  let usageUnit = 1;
  let v2Usage: number | null = null;
  try {
    const line = readFileSync(join(root, 'cpu.stat'), 'utf8')
      .split('\n')
      .find((entry) => entry.startsWith('usage_usec '));
    v2Usage = line
      ? Number.parseInt(line.slice('usage_usec '.length), 10)
      : null;
  } catch {
    v2Usage = null;
  }
  if (v2Usage !== null && Number.isSafeInteger(v2Usage)) {
    usage = v2Usage;
  } else {
    const v1Usage = readNumber(join(root, 'cpuacct', 'cpuacct.usage'));
    if (v1Usage !== null) {
      usage = v1Usage;
      usageUnit = 1_000;
    }
  }
  if (usage === null) return null;
  const current = { path: root, usage, nowMs };
  const previous = sampler.lastCpuSample;
  sampler.lastCpuSample = current;
  if (
    !previous ||
    previous.path !== root ||
    nowMs <= previous.nowMs ||
    usage < previous.usage
  ) {
    return null;
  }
  const elapsedMicros = (nowMs - previous.nowMs) * 1_000;
  const usageMicros = (usage - previous.usage) / usageUnit;
  let v2Quota: { quota: number; period: number } | null = null;
  try {
    const [quotaValue, periodValue] = readFileSync(
      join(root, 'cpu.max'),
      'utf8',
    )
      .trim()
      .split(/\s+/);
    v2Quota =
      quotaValue === 'max'
        ? null
        : {
            quota: Number.parseInt(quotaValue, 10),
            period: Number.parseInt(periodValue, 10),
          };
  } catch {
    v2Quota = null;
  }
  const quota =
    v2Quota?.quota ?? readNumber(join(root, 'cpu', 'cpu.cfs_quota_us'));
  const period =
    v2Quota?.period ?? readNumber(join(root, 'cpu', 'cpu.cfs_period_us'));
  const effectiveQuota =
    quota !== null && Number.isFinite(quota) && quota > 0 ? quota : null;
  const effectivePeriod =
    period !== null && Number.isFinite(period) && period > 0 ? period : null;
  const cpuCapacity =
    effectiveQuota !== null && effectivePeriod !== null
      ? effectiveQuota / effectivePeriod
      : 1;
  const percent = (usageMicros / elapsedMicros / cpuCapacity) * 100;
  return Number.isFinite(percent) ? Math.round(percent * 100) / 100 : null;
}

function dataPath(): string {
  return process.env.RESOURCE_DATA_PATH ?? '/data';
}

function networkTotals(
  path: string,
): { rxBytes: number; txBytes: number } | null {
  try {
    const content = readFileSync(path, 'utf8');
    let rxBytes = 0;
    let txBytes = 0;
    for (const line of content.split('\n')) {
      const match = line.match(/^\s*([^:\s]+):\s*(.*)$/);
      if (!match || match[1] === 'lo') continue;
      const fields = match[2].trim().split(/\s+/);
      const rx = Number.parseInt(fields[0] ?? '', 10);
      const tx = Number.parseInt(fields[8] ?? '', 10);
      if (Number.isSafeInteger(rx) && Number.isSafeInteger(tx)) {
        rxBytes += rx;
        txBytes += tx;
      }
    }
    return { rxBytes, txBytes };
  } catch {
    return null;
  }
}

function networkMeasurement(
  nowMs: number,
): Pick<ResourceSampleInput, 'networkIngressBps' | 'networkEgressBps'> {
  const path = process.env.RESOURCE_NET_PATH ?? '/proc/net/dev';
  const totals = networkTotals(path);
  const current = totals
    ? { path, rxBytes: totals.rxBytes, txBytes: totals.txBytes, nowMs }
    : null;
  const previous = sampler.lastNetworkSample;
  if (current) sampler.lastNetworkSample = current;
  if (
    !current ||
    !previous ||
    previous.path !== path ||
    nowMs <= previous.nowMs ||
    current.rxBytes < previous.rxBytes ||
    current.txBytes < previous.txBytes
  ) {
    return { networkIngressBps: null, networkEgressBps: null };
  }
  const elapsedSeconds = (nowMs - previous.nowMs) / 1_000;
  if (elapsedSeconds <= 0) {
    return { networkIngressBps: null, networkEgressBps: null };
  }
  return {
    networkIngressBps: Math.round(
      (current.rxBytes - previous.rxBytes) / elapsedSeconds,
    ),
    networkEgressBps: Math.round(
      (current.txBytes - previous.txBytes) / elapsedSeconds,
    ),
  };
}

function fileSize(path: string): number | null {
  try {
    const stat = statSync(path);
    return stat.isFile() ? stat.size : null;
  } catch {
    return null;
  }
}

function directorySize(path: string): number | null {
  try {
    const stat = statSync(path);
    if (stat.isFile()) return stat.size;
    if (!stat.isDirectory()) return null;
    return readdirSync(path, { withFileTypes: true }).reduce((total, entry) => {
      if (entry.isSymbolicLink()) return total;
      return total + (directorySize(join(path, entry.name)) ?? 0);
    }, 0);
  } catch {
    return null;
  }
}

function isRealPathInData(root: string, path: string): boolean {
  try {
    const relativePath = relative(realpathSync(root), realpathSync(path));
    return (
      relativePath !== '' &&
      !relativePath.startsWith('..') &&
      !isAbsolute(relativePath)
    );
  } catch {
    return false;
  }
}

function dataMeasurement(): Pick<
  ResourceSampleInput,
  'dataUsedBytes' | 'databaseBytes' | 'walBytes' | 'shmBytes' | 'otherDataBytes'
> {
  const root = dataPath();
  const databasePath = process.env.DATABASE_PATH ?? join(root, 'site.db');
  const walPath = `${databasePath}-wal`;
  const shmPath = `${databasePath}-shm`;
  const databaseBytes = fileSize(databasePath);
  // WAL and SHM sidecars are optional; when the database itself is missing,
  // report null for the root/database and zero for the absent sidecars.
  const walBytes = fileSize(walPath) ?? 0;
  const shmBytes = fileSize(shmPath) ?? 0;
  const componentPaths = [databasePath, walPath, shmPath];
  const dataComponentBytes = componentPaths
    .filter((path) => isRealPathInData(root, path))
    .reduce((total, path) => total + (fileSize(path) ?? 0), 0);
  const dataUsedBytes = directorySize(root);
  return {
    dataUsedBytes,
    databaseBytes,
    walBytes,
    shmBytes,
    otherDataBytes:
      dataUsedBytes !== null
        ? Math.max(0, dataUsedBytes - dataComponentBytes)
        : null,
  };
}

export function dataVolumeFreeBytes(): number | null {
  try {
    const stat = statfsSync(dataPath());
    return Math.max(0, stat.bavail * stat.bsize);
  } catch {
    return null;
  }
}

export function readResourceSample(nowMs = Date.now()): ResourceSampleInput {
  const memory = memoryMeasurement();
  const data = dataMeasurement();
  const network = networkMeasurement(nowMs);
  return {
    ts: nowMs,
    cpuPercent: cpuMeasurement(nowMs),
    ...memory,
    ...data,
    ...network,
    uptimeSeconds: Math.floor(process.uptime()),
  };
}

export function insertResourceSample(sample: ResourceSampleInput): void {
  getDb()
    .prepare(
      `INSERT INTO resource_samples
        (ts, cpu_percent, memory_used_bytes, memory_limit_bytes, data_used_bytes,
         database_bytes, wal_bytes, shm_bytes, other_data_bytes, uptime_seconds,
         network_ingress_bps, network_egress_bps)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      sample.ts,
      sample.cpuPercent,
      sample.memoryUsedBytes,
      sample.memoryLimitBytes,
      sample.dataUsedBytes,
      sample.databaseBytes,
      sample.walBytes,
      sample.shmBytes,
      sample.otherDataBytes,
      sample.uptimeSeconds,
      sample.networkIngressBps,
      sample.networkEgressBps,
    );
}

export function pruneResourceSamples(nowMs = Date.now()): number {
  return getDb()
    .prepare('DELETE FROM resource_samples WHERE ts < ?')
    .run(nowMs - RESOURCE_RETENTION_MS).changes;
}

function saveResourceSample(): void {
  const sample = readResourceSample();
  insertResourceSample(sample);
  pruneResourceSamples(sample.ts);
  sampler.lastSuccessTs = sample.ts;
  sampler.lastError = null;
}

export function stopResourceSampler(): void {
  if (sampler.timer) clearInterval(sampler.timer);
  sampler.timer = null;
  sampler.lastCpuSample = null;
  sampler.lastNetworkSample = null;
  sampler.lastSuccessTs = null;
  sampler.lastError = null;
}

export function startResourceSampler(): (() => void) | null {
  if (!samplerEnabled()) {
    if (sampler.timer) stopResourceSampler();
    return null;
  }
  if (sampler.timer) return null;
  try {
    saveResourceSample();
  } catch {
    sampler.lastError = 'sample_failed';
  }
  sampler.timer = setInterval(() => {
    if (!samplerEnabled()) {
      stopResourceSampler();
      return;
    }
    try {
      saveResourceSample();
    } catch {
      sampler.lastError = 'sample_failed';
    }
  }, FIVE_MINUTES_MS);
  return stopResourceSampler;
}

export function getResourceSamplerStatus(): ResourceSamplerStatus {
  if (samplerEnabled() && sampler.timer === null) {
    startResourceSampler();
  } else if (!samplerEnabled() && sampler.timer) {
    stopResourceSampler();
  }
  return {
    enabled: samplerEnabled(),
    running: sampler.timer !== null,
    lastSuccessTs: sampler.lastSuccessTs,
    lastError: sampler.lastError,
  };
}
