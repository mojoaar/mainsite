import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  GITHUB_CACHE_TTL_MS,
  getGithubActivity,
  getGithubStars,
  githubRepoFromUrl,
  isGithubConfigured,
} from './github';

const NOW = new Date('2026-12-20T12:00:00.000Z');

function responseWith(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

function userNode() {
  return {
    login: 'mojoaar',
    url: 'https://github.com/mojoaar',
    followers: { totalCount: 22 },
    repositories: {
      totalCount: 39,
      nodes: [
        {
          name: 'alpha',
          url: 'https://github.com/mojoaar/alpha',
          description: '  Alpha repo  ',
          stargazerCount: 3,
          updatedAt: '2026-12-19T00:00:00Z',
          primaryLanguage: { name: 'TypeScript', color: '#3178c6' },
          languages: {
            edges: [
              { size: 60, node: { name: 'TypeScript', color: '#3178c6' } },
              { size: 40, node: { name: 'CSS', color: '#563d7c' } },
            ],
          },
        },
        {
          name: 'beta',
          url: 'https://github.com/mojoaar/beta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-18T00:00:00Z',
          primaryLanguage: { name: 'Rust', color: '#dea584' },
          languages: {
            edges: [
              { size: 100, node: { name: 'Rust', color: '#dea584' } },
              { size: 50, node: { name: 'TypeScript', color: '#3178c6' } },
              null,
            ],
          },
        },
        {
          name: 'bad-url',
          url: 'javascript:alert(1)',
          description: 'filtered out',
          stargazerCount: 0,
          updatedAt: '2026-12-17T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        null,
        {
          name: 'gamma',
          url: 'https://github.com/mojoaar/gamma',
          description: '',
          stargazerCount: 1,
          updatedAt: '2026-12-16T00:00:00Z',
          primaryLanguage: { name: 'Go', color: null },
          languages: {
            edges: [{ size: 0, node: { name: 'Go', color: null } }],
          },
        },
        {
          name: 'delta',
          url: 'https://github.com/mojoaar/delta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-15T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'epsilon',
          url: 'https://github.com/mojoaar/epsilon',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-14T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'zeta',
          url: 'https://github.com/mojoaar/zeta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-13T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'eta',
          url: 'https://github.com/mojoaar/eta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-12T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
      ],
    },
    contributionsCollection: {
      contributionCalendar: {
        totalContributions: 7,
        weeks: [
          {
            contributionDays: [
              { date: '2026-12-17', contributionCount: 2 },
              { date: '2026-12-18', contributionCount: 0 },
              { date: '2026-12-19', contributionCount: 1 },
              { date: '2026-12-20', contributionCount: 4 },
            ],
          },
        ],
      },
      totalCommitContributions: 2633,
      totalPullRequestContributions: 8,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 2,
    },
  };
}

const originalToken = process.env.GITHUB_TOKEN;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetTestDb();
  if (originalToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = originalToken;
});

describe('github service', () => {
  it('is hidden when no token is configured and never fetches', async () => {
    delete process.env.GITHUB_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(isGithubConfigured()).toBe(false);
      expect(await getGithubActivity('mojoaar')).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('skips invalid handles without fetching', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(isGithubConfigured()).toBe(true);
      expect(await getGithubActivity('  ')).toBeNull();
      expect(await getGithubActivity('bad handle')).toBeNull();
      expect(await getGithubActivity('-leading')).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('fetches GraphQL, normalizes activity, and caches the result', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fetchMock = vi.fn().mockResolvedValue(
      responseWith({
        data: { user: userNode() },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await withTestDb(async (db) => {
      const activity = await getGithubActivity('mojoaar');
      expect(activity).not.toBeNull();
      expect(activity).toMatchObject({
        login: 'mojoaar',
        url: 'https://github.com/mojoaar',
        followers: 22,
        publicRepos: 39,
        totalContributions: 7,
        commits: 2633,
        pullRequests: 8,
        issues: 0,
        reviews: 2,
        currentStreak: 2,
      });
      expect(activity?.weeks[0].days.map((day) => day.level)).toEqual([
        2, 0, 1, 4,
      ]);
      expect(activity?.languages).toEqual([
        { name: 'TypeScript', color: '#3178c6', percent: 44 },
        { name: 'Rust', color: '#dea584', percent: 40 },
        { name: 'CSS', color: '#563d7c', percent: 16 },
      ]);
      expect(activity?.repos.map((repo) => repo.name)).toEqual([
        'alpha',
        'beta',
        'gamma',
        'delta',
        'epsilon',
        'zeta',
      ]);
      expect(activity?.repos[0]).toMatchObject({
        description: 'Alpha repo',
        stars: 3,
        language: 'TypeScript',
        languageColor: '#3178c6',
      });
      expect(activity?.repos[2]).toMatchObject({
        description: null,
        language: 'Go',
        languageColor: '#8b949e',
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.github.com/graphql');
      expect(init.method).toBe('POST');
      expect(init.cache).toBe('no-store');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        'Bearer secret-token',
      );
      expect(JSON.parse(init.body as string).variables).toEqual({
        login: 'mojoaar',
        from: new Date(NOW.getTime() - 364 * 86_400_000).toISOString(),
        to: NOW.toISOString(),
      });

      const row = db
        .prepare('SELECT cache_key, fetched_at FROM github_cache')
        .get() as { cache_key: string; fetched_at: string };
      expect(row).toEqual({
        cache_key: 'activity:mojoaar',
        fetched_at: NOW.toISOString(),
      });
      expect(JSON.stringify(activity)).not.toContain('secret-token');
    });
  });

  it('serves fresh cached data without fetching again', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const first = vi
      .fn()
      .mockResolvedValue(responseWith({ data: { user: userNode() } }));
    vi.stubGlobal('fetch', first);

    await withTestDb(async () => {
      const initial = await getGithubActivity('mojoaar');
      expect(initial).not.toBeNull();
      const secondFetch = vi.fn();
      vi.stubGlobal('fetch', secondFetch);
      vi.advanceTimersByTime(GITHUB_CACHE_TTL_MS - 1000);
      const cached = await getGithubActivity('MOJOAAR');
      expect(cached).toEqual(initial);
      expect(secondFetch).not.toHaveBeenCalled();
    });
  });

  it('returns stale cached data when refresh fails, and refreshes when it succeeds', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const first = vi
      .fn()
      .mockResolvedValue(responseWith({ data: { user: userNode() } }));
    vi.stubGlobal('fetch', first);

    await withTestDb(async (db) => {
      const initial = await getGithubActivity('mojoaar');
      expect(initial).not.toBeNull();
      db.prepare('UPDATE github_cache SET fetched_at = ?').run(
        new Date(NOW.getTime() - GITHUB_CACHE_TTL_MS - 1).toISOString(),
      );

      const failing = vi.fn().mockRejectedValue(new Error('network down'));
      vi.stubGlobal('fetch', failing);
      expect(await getGithubActivity('mojoaar')).toEqual(initial);
      expect(failing).toHaveBeenCalledTimes(1);

      const malformed = vi.fn().mockResolvedValue(responseWith({ data: {} }));
      vi.stubGlobal('fetch', malformed);
      expect(await getGithubActivity('mojoaar')).toEqual(initial);

      const nextTime = new Date(NOW.getTime() + 1000);
      vi.setSystemTime(nextTime);
      const updated = userNode();
      updated.followers.totalCount = 23;
      const refreshing = vi
        .fn()
        .mockResolvedValue(responseWith({ data: { user: updated } }));
      vi.stubGlobal('fetch', refreshing);
      const refreshed = await getGithubActivity('mojoaar');
      expect(refreshed?.followers).toBe(23);
      const row = db.prepare('SELECT fetched_at FROM github_cache').get() as {
        fetched_at: string;
      };
      expect(row.fetched_at).toBe(nextTime.toISOString());
    });
  });

  it('returns null on failure when no usable cache exists', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    const fetchMock = vi.fn().mockResolvedValue(responseWith({}, false));
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(await getGithubActivity('mojoaar')).toBeNull();
      fetchMock.mockResolvedValue(
        responseWith({
          errors: [{ message: 'Not found' }],
          data: { user: null },
        }),
      );
      expect(await getGithubActivity('mojoaar')).toBeNull();
    });
  });

  it('ignores an invalid cached payload and refetches', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    const fetchMock = vi
      .fn()
      .mockResolvedValue(responseWith({ data: { user: userNode() } }));
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async (db) => {
      db.prepare(
        'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
      ).run('activity:mojoaar', '{"broken":true}', new Date().toISOString());
      const activity = await getGithubActivity('mojoaar');
      expect(activity?.login).toBe('mojoaar');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe('github repo parsing', () => {
  it('extracts owner and repo from GitHub URLs only', () => {
    expect(githubRepoFromUrl('https://github.com/mojoaar/rtop')).toBe(
      'mojoaar/rtop',
    );
    expect(githubRepoFromUrl('https://www.github.com/MojoAar/RTop.git/')).toBe(
      'mojoaar/rtop',
    );
    expect(githubRepoFromUrl('https://echo.johansen.foo')).toBeNull();
    expect(githubRepoFromUrl('https://github.com/mojoaar')).toBeNull();
    expect(
      githubRepoFromUrl('https://github.com/mojoaar/rtop/tree/main'),
    ).toBeNull();
    expect(
      githubRepoFromUrl('https://github.com/mojoaar/rtop?tab=readme'),
    ).toBeNull();
    expect(githubRepoFromUrl('javascript:alert(1)')).toBeNull();
    expect(githubRepoFromUrl(null)).toBeNull();
  });
});

describe('github stars', () => {
  it('fetches, caches, and deduplicates repo stars', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      void init;
      if (url.endsWith('/repos/mojoaar/atlascmdb')) {
        return Promise.resolve(responseWith({ stargazers_count: 42 }));
      }
      return Promise.resolve(responseWith({ stargazers_count: 7 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async (db) => {
      const stars = await getGithubStars([
        'mojoaar/atlascmdb',
        'MOJOAAR/ATLASCMDB',
        'mojoaar/clutch',
        'not a repo',
      ]);
      expect(stars).toEqual({ 'mojoaar/atlascmdb': 42, 'mojoaar/clutch': 7 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect((firstInit.headers as Record<string, string>).Authorization).toBe(
        'Bearer secret-token',
      );

      const cached = await getGithubStars(['mojoaar/atlascmdb']);
      expect(cached).toEqual({ 'mojoaar/atlascmdb': 42 });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      db.prepare('UPDATE github_cache SET fetched_at = ?').run(
        new Date(NOW.getTime() - GITHUB_CACHE_TTL_MS - 1).toISOString(),
      );
      fetchMock.mockRejectedValueOnce(new Error('network down'));
      expect(await getGithubStars(['mojoaar/atlascmdb'])).toEqual({
        'mojoaar/atlascmdb': 42,
      });
      const row = db
        .prepare('SELECT payload FROM github_cache WHERE cache_key = ?')
        .get('stars:mojoaar/atlascmdb') as { payload: string };
      expect(JSON.parse(row.payload)).toEqual({ stars: 42 });
    });
  });

  it('works without a token and returns no entry for failed or malformed responses', async () => {
    delete process.env.GITHUB_TOKEN;
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fetchMock = vi
      .fn((url: string, init?: RequestInit): Promise<Response> => {
        void url;
        void init;
        return Promise.resolve(responseWith({}));
      })
      .mockResolvedValueOnce(responseWith({ stargazers_count: 3 }))
      .mockResolvedValueOnce(responseWith({}, false))
      .mockResolvedValueOnce(responseWith({ stargazers_count: -1 }));
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(
        await getGithubStars([
          'mojoaar/rtop',
          'mojoaar/clutch',
          'mojoaar/sigrun',
          'mojoaar/rtop',
        ]),
      ).toEqual({ 'mojoaar/rtop': 3 });
      const firstInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(
        (firstInit.headers as Record<string, string>).Authorization,
      ).toBeUndefined();
    });
  });
});
