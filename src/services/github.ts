import { z } from 'zod';
import { getDb } from '../db/client';
import { getAdminProfile } from './profile';
import { getEnv } from '../lib/env';
import { safeHttpUrl } from '../lib/links';

export const GITHUB_CACHE_TTL_MS = 30 * 60 * 1000;

function githubCacheTtlMs(): number {
  try {
    return getAdminProfile().githubRefreshMinutes * 60 * 1000;
  } catch {
    return GITHUB_CACHE_TTL_MS;
  }
}
export const GITHUB_FETCH_TIMEOUT_MS = 4000;

const GITHUB_GRAPHQL_URL = 'https://api.github.com/graphql';
const GITHUB_API_URL = 'https://api.github.com';
const GITHUB_USERNAME = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
const GITHUB_FULL_NAME = /^[a-z\d-]+\/[a-z\d._-]+$/i;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const FALLBACK_LANGUAGE_COLOR = '#8b949e';

const starsResponseSchema = z.object({
  stargazers_count: z.number().int().nonnegative(),
});

const starsCacheSchema = z.object({
  stars: z.number().int().nonnegative(),
});

const daySchema = z.object({
  date: z.string(),
  count: z.number(),
  level: z.number().int().min(0).max(4),
});

const activitySchema = z.object({
  login: z.string(),
  url: z.string(),
  followers: z.number(),
  publicRepos: z.number(),
  totalContributions: z.number(),
  commits: z.number(),
  pullRequests: z.number(),
  issues: z.number(),
  reviews: z.number(),
  currentStreak: z.number(),
  weeks: z.array(z.object({ days: z.array(daySchema) })),
  languages: z.array(
    z.object({ name: z.string(), color: z.string(), percent: z.number() }),
  ),
  repos: z.array(
    z.object({
      name: z.string(),
      url: z.string(),
      description: z.string().nullable(),
      stars: z.number(),
      language: z.string().nullable(),
      languageColor: z.string().nullable(),
      updatedAt: z.string(),
    }),
  ),
});

export type GithubActivity = z.infer<typeof activitySchema>;

const languageEdgeSchema = z.object({
  size: z.number(),
  node: z.object({
    name: z.string(),
    color: z.string().nullable().optional(),
  }),
});

const repoNodeSchema = z.object({
  name: z.string(),
  url: z.string(),
  description: z.string().nullable().optional(),
  stargazerCount: z.number(),
  updatedAt: z.string(),
  primaryLanguage: z
    .object({
      name: z.string(),
      color: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  languages: z
    .object({
      edges: z.array(languageEdgeSchema.nullable()),
    })
    .optional(),
});

const graphqlSchema = z.object({
  data: z
    .object({
      user: z
        .object({
          login: z.string(),
          url: z.string(),
          followers: z.object({ totalCount: z.number() }),
          repositories: z.object({
            totalCount: z.number(),
            nodes: z.array(repoNodeSchema.nullable()),
          }),
          contributionsCollection: z.object({
            totalCommitContributions: z.number(),
            totalPullRequestContributions: z.number(),
            totalIssueContributions: z.number(),
            totalPullRequestReviewContributions: z.number(),
            contributionCalendar: z.object({
              totalContributions: z.number(),
              weeks: z.array(
                z.object({
                  contributionDays: z.array(
                    z.object({
                      date: z.string(),
                      contributionCount: z.number(),
                    }),
                  ),
                }),
              ),
            }),
          }),
        })
        .nullable(),
    })
    .nullable(),
  errors: z.array(z.unknown()).optional(),
});

const GITHUB_QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login
    url
    followers { totalCount }
    repositories(privacy: PUBLIC, ownerAffiliations: OWNER, first: 30, orderBy: { field: PUSHED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        url
        description
        stargazerCount
        updatedAt
        primaryLanguage { name color }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
    }
  }
}`;

function trimmed(value: string | undefined): string | null {
  const result = value?.trim();
  return result ? result : null;
}

function githubToken(): string | null {
  try {
    return trimmed(getEnv().GITHUB_TOKEN);
  } catch {
    return trimmed(process.env.GITHUB_TOKEN);
  }
}

export function isGithubConfigured(): boolean {
  return githubToken() !== null;
}

function normalizeColor(value: string | null | undefined): string {
  return value && COLOR.test(value) ? value : FALLBACK_LANGUAGE_COLOR;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return isoDate(value);
}

function currentStreak(
  days: { date: string; count: number }[],
  now: Date,
): number {
  const counts = new Map(days.map((day) => [day.date, day.count]));
  let cursor = isoDate(now);
  if ((counts.get(cursor) ?? 0) === 0) cursor = shiftDate(cursor, -1);
  let streak = 0;
  while ((counts.get(cursor) ?? 0) > 0) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

function contributionLevel(count: number, max: number): number {
  if (count <= 0) return 0;
  if (max <= 0) return 1;
  const ratio = count / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

type RepoNode = NonNullable<z.infer<typeof repoNodeSchema>>;
type LanguageEdge = NonNullable<z.infer<typeof languageEdgeSchema>>;

interface NormalizedRepo {
  name: string;
  url: string;
  description: string | null;
  stars: number;
  language: string | null;
  languageColor: string | null;
  updatedAt: string;
  languageSizes: { name: string; color?: string | null; size: number }[];
}

function buildActivity(
  user: NonNullable<NonNullable<z.infer<typeof graphqlSchema>['data']>['user']>,
  now: Date,
): GithubActivity {
  const collection = user.contributionsCollection;
  const rawWeeks = collection.contributionCalendar.weeks.map((week) =>
    week.contributionDays.map((day) => ({
      date: day.date,
      count: day.contributionCount,
    })),
  );
  const maxCount = Math.max(1, ...rawWeeks.flat().map((day) => day.count));
  const weeks = rawWeeks.map((week) => ({
    days: week.map((day) => ({
      ...day,
      level: contributionLevel(day.count, maxCount),
    })),
  }));

  const allDays = rawWeeks.flat();
  const normalized: (NormalizedRepo | null)[] = user.repositories.nodes
    .filter((repo): repo is RepoNode => repo !== null)
    .map((repo) => {
      const url = safeHttpUrl(repo.url);
      if (!url) return null;
      const primary = repo.primaryLanguage;
      return {
        name: repo.name,
        url,
        description: repo.description?.trim() || null,
        stars: repo.stargazerCount,
        language: primary?.name ?? null,
        languageColor: primary?.name ? normalizeColor(primary?.color) : null,
        updatedAt: repo.updatedAt,
        languageSizes: (repo.languages?.edges ?? [])
          .filter((edge): edge is LanguageEdge => edge !== null)
          .map((edge) => ({
            name: edge.node.name,
            color: edge.node.color,
            size: edge.size,
          })),
      };
    });
  const repos = normalized.filter(
    (repo): repo is NormalizedRepo => repo !== null,
  );

  const totals = new Map<string, { size: number; color: string }>();
  for (const repo of repos) {
    for (const language of repo.languageSizes) {
      if (language.size <= 0) continue;
      const existing = totals.get(language.name);
      if (existing) {
        existing.size += language.size;
        if (existing.color === FALLBACK_LANGUAGE_COLOR && language.color) {
          existing.color = normalizeColor(language.color);
        }
      } else {
        totals.set(language.name, {
          size: language.size,
          color: normalizeColor(language.color),
        });
      }
    }
  }

  const languageTotal = [...totals.values()].reduce(
    (sum, language) => sum + language.size,
    0,
  );
  const languages = [...totals.entries()]
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 5)
    .map(([name, language]) => ({
      name,
      color: language.color,
      percent:
        languageTotal > 0
          ? Math.round((language.size / languageTotal) * 100)
          : 0,
    }));

  const url = safeHttpUrl(user.url) ?? `https://github.com/${user.login}`;
  return {
    login: user.login,
    url,
    followers: user.followers.totalCount,
    publicRepos: user.repositories.totalCount,
    totalContributions: collection.contributionCalendar.totalContributions,
    commits: collection.totalCommitContributions,
    pullRequests: collection.totalPullRequestContributions,
    issues: collection.totalIssueContributions,
    reviews: collection.totalPullRequestReviewContributions,
    currentStreak: currentStreak(allDays, now),
    weeks,
    languages,
    repos: repos.slice(0, 6).map((repo) => ({
      name: repo.name,
      url: repo.url,
      description: repo.description,
      stars: repo.stars,
      language: repo.language,
      languageColor: repo.languageColor,
      updatedAt: repo.updatedAt,
    })),
  };
}

const IN_FLIGHT_KEY = Symbol.for('mainsite.github.inflight');

function inFlightRefreshes(): Map<string, Promise<unknown>> {
  const store = globalThis as Record<
    symbol,
    Map<string, Promise<unknown>> | undefined
  >;
  let refreshes = store[IN_FLIGHT_KEY];
  if (!refreshes) {
    refreshes = new Map();
    store[IN_FLIGHT_KEY] = refreshes;
  }
  return refreshes;
}

function joinRefresh<T>(key: string, run: () => Promise<T>): Promise<T> {
  const refreshes = inFlightRefreshes();
  const existing = refreshes.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = run().finally(() => {
    if (refreshes.get(key) === promise) refreshes.delete(key);
  });
  refreshes.set(key, promise);
  return promise;
}

function isFresh(fetchedAt: string): boolean {
  const age = Date.now() - new Date(fetchedAt).getTime();
  return age >= 0 && age < githubCacheTtlMs();
}

function readCacheEntry<T>(
  key: string,
  schema: z.ZodType<T>,
): { value: T; fetchedAt: string } | null {
  try {
    const row = getDb()
      .prepare(
        'SELECT payload, fetched_at FROM github_cache WHERE cache_key = ?',
      )
      .get(key) as { payload: string; fetched_at: string } | undefined;
    if (!row) return null;
    const parsed = schema.safeParse(JSON.parse(row.payload));
    if (!parsed.success) return null;
    return { value: parsed.data, fetchedAt: row.fetched_at };
  } catch {
    return null;
  }
}

function writeCacheEntry(
  key: string,
  payload: unknown,
  fetchedAt: string,
): void {
  try {
    getDb()
      .prepare(
        'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at',
      )
      .run(key, JSON.stringify(payload), fetchedAt);
  } catch {
    // The widget is optional; a cache failure should not break the page.
  }
}

async function fetchGithub(handle: string): Promise<GithubActivity | null> {
  const token = githubToken();
  if (!token) return null;
  const now = new Date();
  const from = new Date(now.getTime() - 364 * 24 * 60 * 60 * 1000);
  try {
    const response = await fetch(GITHUB_GRAPHQL_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        query: GITHUB_QUERY,
        variables: {
          login: handle,
          from: from.toISOString(),
          to: now.toISOString(),
        },
      }),
      signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const parsed = graphqlSchema.safeParse(await response.json());
    if (!parsed.success || parsed.data.errors?.length) return null;
    const user = parsed.data.data?.user;
    if (!user) return null;
    return buildActivity(user, now);
  } catch {
    return null;
  }
}

function refreshActivity(
  key: string,
  login: string,
  fallback: GithubActivity | null,
): Promise<GithubActivity | null> {
  return joinRefresh(key, async () => {
    try {
      const fresh = await fetchGithub(login);
      if (!fresh) return fallback;
      writeCacheEntry(key, fresh, new Date().toISOString());
      return fresh;
    } catch {
      return fallback;
    }
  });
}

export async function getGithubActivity(
  handle: string,
): Promise<GithubActivity | null> {
  const login = handle.trim();
  if (!githubToken() || !GITHUB_USERNAME.test(login)) return null;
  const key = `activity:${login.toLowerCase()}`;
  const cached = readCacheEntry(key, activitySchema);
  if (cached && isFresh(cached.fetchedAt)) return cached.value;
  if (cached) {
    void refreshActivity(key, login, cached.value).catch(() => cached.value);
    return cached.value;
  }
  return refreshActivity(key, login, null).catch(() => null);
}

export function githubRepoFromUrl(
  value: string | null | undefined,
): string | null {
  const raw = safeHttpUrl(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.hostname.toLowerCase().replace(/^www\./, '') !== 'github.com') {
      return null;
    }
    if (url.search || url.hash) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 2) return null;
    const repo = segments[1].replace(/\.git$/i, '');
    const full = `${segments[0]}/${repo}`.toLowerCase();
    return GITHUB_FULL_NAME.test(full) ? full : null;
  } catch {
    return null;
  }
}

function readStarsCaches(
  keys: string[],
): Map<string, { stars: number; fetchedAt: string }> {
  const result = new Map<string, { stars: number; fetchedAt: string }>();
  if (keys.length === 0) return result;
  try {
    const placeholders = keys.map(() => '?').join(', ');
    const rows = getDb()
      .prepare(
        `SELECT cache_key, payload, fetched_at FROM github_cache WHERE cache_key IN (${placeholders})`,
      )
      .all(...keys) as {
      cache_key: string;
      payload: string;
      fetched_at: string;
    }[];
    for (const row of rows) {
      try {
        const parsed = starsCacheSchema.safeParse(JSON.parse(row.payload));
        if (parsed.success) {
          result.set(row.cache_key, {
            stars: parsed.data.stars,
            fetchedAt: row.fetched_at,
          });
        }
      } catch {
        // Ignore a malformed cached payload and refetch it.
      }
    }
  } catch {
    return new Map();
  }
  return result;
}

async function fetchStars(fullName: string): Promise<number | null> {
  const token = githubToken();
  try {
    const response = await fetch(
      `${GITHUB_API_URL}/repos/${fullName.split('/').map(encodeURIComponent).join('/')}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'mainsite',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(GITHUB_FETCH_TIMEOUT_MS),
        cache: 'no-store',
      },
    );
    if (!response.ok) return null;
    const parsed = starsResponseSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.stargazers_count : null;
  } catch {
    return null;
  }
}

function refreshStars(
  key: string,
  fullName: string,
  fallback: number | null,
): Promise<number | null> {
  return joinRefresh(key, async () => {
    try {
      const fresh = await fetchStars(fullName);
      if (fresh === null) return fallback;
      writeCacheEntry(key, { stars: fresh }, new Date().toISOString());
      return fresh;
    } catch {
      return fallback;
    }
  });
}

export async function getGithubStars(
  repoFullNames: string[],
): Promise<Record<string, number>> {
  const names = [
    ...new Set(
      repoFullNames
        .map((name) => name.trim().toLowerCase())
        .filter((name) => GITHUB_FULL_NAME.test(name)),
    ),
  ];
  if (names.length === 0) return {};
  const cachedByName = readStarsCaches(names.map((name) => `stars:${name}`));
  const entries = await Promise.all(
    names.map(async (fullName) => {
      const key = `stars:${fullName}`;
      const cached = cachedByName.get(key);
      if (cached && isFresh(cached.fetchedAt)) {
        return [fullName, cached.stars] as const;
      }
      if (cached) {
        void refreshStars(key, fullName, cached.stars).catch(
          () => cached.stars,
        );
        return [fullName, cached.stars] as const;
      }
      const fresh = await refreshStars(key, fullName, null).catch(() => null);
      return fresh === null ? null : ([fullName, fresh] as const);
    }),
  );
  return Object.fromEntries(
    entries.filter(
      (entry): entry is readonly [string, number] => entry !== null,
    ),
  );
}
