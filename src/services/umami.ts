import { z } from 'zod';
import { getEnv } from '../lib/env';
import { AppError } from '../lib/errors';
import { rangeMs, type StatsRange } from './stats';

// Umami API shape verified 2026-12-20 against official docs for Umami v3.5.1:
// - https://docs.umami.is/docs/api/common-endpoints
// - https://docs.umami.is/docs/api-reference/get-website-stats
// - https://docs.umami.is/docs/api-reference/get-website-metrics
// - Context7 /umami-software/umami (endpoints and analytics schemas)
//
// Auth: Authorization: Bearer <API key or login token>.
// Base: self-hosted API lives at <instance>/api, cloud at https://api.umami.is/v1.
// UMAMI_API_URL is the instance origin (or an explicit .../api or .../v1 base).
// Endpoints used:
//   GET /api/websites/{websiteId}/stats?startAt=<ms>&endAt=<ms>
//     -> { pageviews, visitors, visits, bounces, totaltime, comparison? } (all numbers)
//   GET /api/websites/{websiteId}/metrics?type=path|referrer&startAt=<ms>&endAt=<ms>&limit=10
//     -> [{ t?, x: string | null, y: number }]
//   startAt and endAt are Unix epoch milliseconds. We always send explicit
//   startAt/endAt built from the built-in stats range (endAt = now, startAt =
//   now - rangeMs). Malformed rows or non-2xx responses map to 502
//   umami_unavailable without exposing the URL or API key.

export interface UmamiEntry {
  label: string;
  count: number;
}

// REST and MCP stats endpoints return these objects directly (not wrapped).
export interface UmamiOverview {
  pageviews: number;
  visitors: number;
  visits: number;
  bounces: number;
  totaltime: number;
  topPages: UmamiEntry[];
}

export interface UmamiPages {
  topPages: UmamiEntry[];
  referrers: UmamiEntry[];
}

export interface UmamiReport {
  overview: UmamiOverview;
  pages: UmamiPages;
}

export interface UmamiScriptConfig {
  scriptUrl: string;
  websiteId: string;
}

/** Upstream analytics fetches are bounded so a stalled Umami cannot block the dashboard. */
export const UMAMI_FETCH_TIMEOUT_MS = 4000;

type UmamiEnvValues = Pick<
  ReturnType<typeof getEnv>,
  'UMAMI_SCRIPT_URL' | 'UMAMI_WEBSITE_ID' | 'UMAMI_API_URL' | 'UMAMI_API_KEY'
>;

function umamiEnv(): UmamiEnvValues {
  try {
    return getEnv();
  } catch {
    // Umami flags are optional; do not require unrelated env (e.g. SESSION_SECRET) to inspect them.
    return {
      UMAMI_SCRIPT_URL: process.env.UMAMI_SCRIPT_URL,
      UMAMI_WEBSITE_ID: process.env.UMAMI_WEBSITE_ID,
      UMAMI_API_URL: process.env.UMAMI_API_URL,
      UMAMI_API_KEY: process.env.UMAMI_API_KEY,
    };
  }
}

function trimmed(value: string | undefined): string | null {
  const result = value?.trim();
  return result ? result : null;
}

export function isUmamiScriptConfigured(): boolean {
  return getUmamiScriptConfig() !== null;
}

export function getUmamiScriptConfig(): UmamiScriptConfig | null {
  const env = umamiEnv();
  const scriptUrl = trimmed(env.UMAMI_SCRIPT_URL);
  const websiteId = trimmed(env.UMAMI_WEBSITE_ID);
  if (!scriptUrl || !websiteId) return null;
  return { scriptUrl, websiteId };
}

export function isUmamiApiConfigured(): boolean {
  const env = umamiEnv();
  return Boolean(trimmed(env.UMAMI_API_URL) && trimmed(env.UMAMI_API_KEY));
}

function notConfigured(): AppError {
  return new AppError('umami_not_configured', 503, 'Umami is not configured');
}

function unavailable(): AppError {
  return new AppError('umami_unavailable', 502, 'Umami is unavailable');
}

const umamiStatsSchema = z.object({
  pageviews: z.number(),
  visitors: z.number(),
  visits: z.number(),
  bounces: z.number(),
  totaltime: z.number(),
  comparison: z.unknown().optional(),
});

const umamiMetricRowSchema = z.object({
  t: z.string().nullable().optional(),
  x: z.string().nullable(),
  y: z.number(),
});

const umamiMetricsSchema = z.array(umamiMetricRowSchema);

type UmamiMetricRow = z.infer<typeof umamiMetricRowSchema>;

function apiRoot(rawUrl: string): string {
  const base = rawUrl.replace(/\/+$/, '');
  if (/\/api$/i.test(base) || /\/v1$/i.test(base)) return base;
  return `${base}/api`;
}

function normalizeEntries(rows: UmamiMetricRow[]): UmamiEntry[] {
  return rows.map((row) => ({
    label: row.x?.trim() || '(direct)',
    count: row.y,
  }));
}

async function umamiFetch<T>(
  path: string,
  params: Record<string, string>,
  schema: z.ZodType<T>,
): Promise<T> {
  const env = umamiEnv();
  const baseUrl = trimmed(env.UMAMI_API_URL);
  const apiKey = trimmed(env.UMAMI_API_KEY);
  const websiteId = trimmed(env.UMAMI_WEBSITE_ID);
  if (!baseUrl || !apiKey || !websiteId) throw notConfigured();

  let requestUrl: string;
  try {
    const url = new URL(
      `${apiRoot(baseUrl)}/websites/${encodeURIComponent(websiteId)}/${path}`,
    );
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    requestUrl = url.toString();
  } catch {
    throw unavailable();
  }

  let response: Response;
  try {
    response = await fetch(requestUrl, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(UMAMI_FETCH_TIMEOUT_MS),
    });
  } catch {
    throw unavailable();
  }
  if (!response.ok) throw unavailable();

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw unavailable();
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw unavailable();
  return parsed.data;
}

function rangeParams(range: StatsRange): Record<string, string> {
  const endAt = Date.now();
  return {
    startAt: String(endAt - rangeMs(range)),
    endAt: String(endAt),
  };
}

function fetchStats(params: Record<string, string>) {
  return umamiFetch('stats', params, umamiStatsSchema);
}

async function fetchEntries(
  params: Record<string, string>,
  type: 'path' | 'referrer',
): Promise<UmamiEntry[]> {
  const rows = await umamiFetch(
    'metrics',
    { ...params, type, limit: '10' },
    umamiMetricsSchema,
  );
  return normalizeEntries(rows);
}

function overviewFrom(
  stats: z.infer<typeof umamiStatsSchema>,
  topPages: UmamiEntry[],
): UmamiOverview {
  return {
    pageviews: stats.pageviews,
    visitors: stats.visitors,
    visits: stats.visits,
    bounces: stats.bounces,
    totaltime: stats.totaltime,
    topPages,
  };
}

export async function getUmamiOverview(
  range: StatsRange,
): Promise<UmamiOverview> {
  const params = rangeParams(range);
  const [stats, topPages] = await Promise.all([
    fetchStats(params),
    fetchEntries(params, 'path'),
  ]);
  return overviewFrom(stats, topPages);
}

export async function getUmamiPages(range: StatsRange): Promise<UmamiPages> {
  const params = rangeParams(range);
  const [topPages, referrers] = await Promise.all([
    fetchEntries(params, 'path'),
    fetchEntries(params, 'referrer'),
  ]);
  return { topPages, referrers };
}

export async function getUmamiReport(range: StatsRange): Promise<UmamiReport> {
  const params = rangeParams(range);
  const [stats, topPages, referrers] = await Promise.all([
    fetchStats(params),
    fetchEntries(params, 'path'),
    fetchEntries(params, 'referrer'),
  ]);
  return {
    overview: overviewFrom(stats, topPages),
    pages: { topPages, referrers },
  };
}
