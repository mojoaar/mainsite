import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  GITHUB_CACHE_TTL_MS,
  GITHUB_FETCH_TIMEOUT_MS,
  getGithubActivity,
  type GithubActivity,
  getGithubStars,
  githubRepoFromUrl,
  isGithubConfigured,
} from './github';

const NOW = new Date('2026-12-20T12:00:00.000Z');
const IN_FLIGHT_KEY = Symbol.for('mainsite.github.inflight');

function responseWith(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushAsync(rounds = 10): Promise<void> {
  for (let index = 0; index < rounds; index += 1) await Promise.resolve();
}

function userNode() {
  return {
    login: 'example-user',
    url: 'https://github.com/example-user',
    followers: { totalCount: 22 },
    repositories: {
      totalCount: 39,
      nodes: [
        {
          name: 'alpha',
          url: 'https://github.com/example-user/alpha',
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
          url: 'https://github.com/example-user/beta',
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
          url: 'https://github.com/example-user/gamma',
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
          url: 'https://github.com/example-user/delta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-15T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'epsilon',
          url: 'https://github.com/example-user/epsilon',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-14T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'zeta',
          url: 'https://github.com/example-user/zeta',
          description: null,
          stargazerCount: 0,
          updatedAt: '2026-12-13T00:00:00Z',
          primaryLanguage: null,
          languages: { edges: [] },
        },
        {
          name: 'eta',
          url: 'https://github.com/example-user/eta',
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
  vi.restoreAllMocks();
  const inFlight = (
    globalThis as Record<symbol, Map<string, unknown> | undefined>
  )[IN_FLIGHT_KEY];
  inFlight?.clear();
  resetTestDb();
  if (originalToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = originalToken;
});

describe('github service', () => {
  it('uses a four second fetch timeout', () => {
    expect(GITHUB_FETCH_TIMEOUT_MS).toBe(4000);
  });

  it('is hidden when no token is configured and never fetches', async () => {
    delete process.env.GITHUB_TOKEN;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(isGithubConfigured()).toBe(false);
      expect(await getGithubActivity('example-user')).toBeNull();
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
      const activity = await getGithubActivity('example-user');
      expect(activity).not.toBeNull();
      expect(activity).toMatchObject({
        login: 'example-user',
        url: 'https://github.com/example-user',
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
        login: 'example-user',
        from: new Date(NOW.getTime() - 364 * 86_400_000).toISOString(),
        to: NOW.toISOString(),
      });

      const row = db
        .prepare('SELECT cache_key, fetched_at FROM github_cache')
        .get() as { cache_key: string; fetched_at: string };
      expect(row).toEqual({
        cache_key: 'activity:example-user',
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
      const initial = await getGithubActivity('example-user');
      expect(initial).not.toBeNull();
      const secondFetch = vi.fn();
      vi.stubGlobal('fetch', secondFetch);
      vi.advanceTimersByTime(GITHUB_CACHE_TTL_MS - 1000);
      const cached = await getGithubActivity('EXAMPLE-USER');
      expect(cached).toEqual(initial);
      expect(secondFetch).not.toHaveBeenCalled();
    });
  });

  it('shares one fetch across concurrent activity readers without cache', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const pending = deferred<Response>();
    const fetchMock = vi.fn(() => pending.promise);
    vi.stubGlobal('fetch', fetchMock);

    await withTestDb(async () => {
      const first = getGithubActivity('example-user');
      const second = getGithubActivity('example-user');
      expect(fetchMock).toHaveBeenCalledTimes(1);

      pending.resolve(responseWith({ data: { user: userNode() } }));
      const [a, b] = await Promise.all([first, second]);
      expect(a?.login).toBe('example-user');
      expect(b).toEqual(a);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('serves stale activity before a shared refresh and updates the cache once', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const first = vi
      .fn()
      .mockResolvedValue(responseWith({ data: { user: userNode() } }));
    vi.stubGlobal('fetch', first);

    await withTestDb(async (db) => {
      const initial = await getGithubActivity('example-user');
      expect(initial).not.toBeNull();
      db.prepare('UPDATE github_cache SET fetched_at = ?').run(
        new Date(NOW.getTime() - GITHUB_CACHE_TTL_MS - 1).toISOString(),
      );

      const pending = deferred<Response>();
      const refreshMock = vi.fn(() => pending.promise);
      vi.stubGlobal('fetch', refreshMock);
      const settled: (GithubActivity | null)[] = [];
      const firstReader = getGithubActivity('example-user').then((value) => {
        settled.push(value);
        return value;
      });
      const secondReader = getGithubActivity('EXAMPLE-USER').then((value) => {
        settled.push(value);
        return value;
      });
      await flushAsync();
      expect(settled).toEqual([initial, initial]);
      expect(refreshMock).toHaveBeenCalledTimes(1);

      const refreshTime = new Date(NOW.getTime() + 1000);
      vi.setSystemTime(refreshTime);
      const updated = userNode();
      updated.followers.totalCount = 23;
      pending.resolve(responseWith({ data: { user: updated } }));
      await flushAsync();

      const row = db
        .prepare(
          'SELECT payload, fetched_at FROM github_cache WHERE cache_key = ?',
        )
        .get('activity:example-user') as {
        payload: string;
        fetched_at: string;
      };
      expect(row.fetched_at).toBe(refreshTime.toISOString());
      expect(JSON.parse(row.payload).followers).toBe(23);
      expect(await firstReader).toEqual(initial);
      expect(await secondReader).toEqual(initial);
    });
  });

  it('keeps stale activity when the background refresh fails', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const first = vi
      .fn()
      .mockResolvedValue(responseWith({ data: { user: userNode() } }));
    vi.stubGlobal('fetch', first);

    await withTestDb(async (db) => {
      const initial = await getGithubActivity('example-user');
      const oldFetchedAt = new Date(
        NOW.getTime() - GITHUB_CACHE_TTL_MS - 1,
      ).toISOString();
      db.prepare('UPDATE github_cache SET fetched_at = ?').run(oldFetchedAt);

      const pending = deferred<Response>();
      const failing = vi.fn(() => pending.promise);
      vi.stubGlobal('fetch', failing);
      expect(await getGithubActivity('example-user')).toEqual(initial);
      expect(failing).toHaveBeenCalledTimes(1);
      pending.reject(new Error('network down'));
      await flushAsync();

      const row = db
        .prepare(
          'SELECT payload, fetched_at FROM github_cache WHERE cache_key = ?',
        )
        .get('activity:example-user') as {
        payload: string;
        fetched_at: string;
      };
      expect(row.fetched_at).toBe(oldFetchedAt);
      expect(JSON.parse(row.payload)).toEqual(initial);
    });
  });

  it('returns null on failure when no usable cache exists', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    const fetchMock = vi.fn().mockResolvedValue(responseWith({}, false));
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      expect(await getGithubActivity('example-user')).toBeNull();
      fetchMock.mockResolvedValue(
        responseWith({
          errors: [{ message: 'Not found' }],
          data: { user: null },
        }),
      );
      expect(await getGithubActivity('example-user')).toBeNull();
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
      ).run(
        'activity:example-user',
        '{"broken":true}',
        new Date().toISOString(),
      );
      const activity = await getGithubActivity('example-user');
      expect(activity?.login).toBe('example-user');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe('github repo parsing', () => {
  it('extracts owner and repo from GitHub URLs only', () => {
    expect(githubRepoFromUrl('https://github.com/example-user/rtop')).toBe(
      'example-user/rtop',
    );
    expect(
      githubRepoFromUrl('https://www.github.com/Example-User/RTop.git/'),
    ).toBe('example-user/rtop');
    expect(githubRepoFromUrl('https://echo.example.foo')).toBeNull();
    expect(githubRepoFromUrl('https://github.com/example-user')).toBeNull();
    expect(
      githubRepoFromUrl('https://github.com/example-user/rtop/tree/main'),
    ).toBeNull();
    expect(
      githubRepoFromUrl('https://github.com/example-user/rtop?tab=readme'),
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
      if (url.endsWith('/repos/example-user/atlascmdb')) {
        return Promise.resolve(responseWith({ stargazers_count: 42 }));
      }
      return Promise.resolve(responseWith({ stargazers_count: 7 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      const stars = await getGithubStars([
        'example-user/atlascmdb',
        'EXAMPLE-USER/ATLASCMDB',
        'example-user/clutch',
        'not a repo',
      ]);
      expect(stars).toEqual({
        'example-user/atlascmdb': 42,
        'example-user/clutch': 7,
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const firstInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect((firstInit.headers as Record<string, string>).Authorization).toBe(
        'Bearer secret-token',
      );

      const cached = await getGithubStars(['example-user/atlascmdb']);
      expect(cached).toEqual({ 'example-user/atlascmdb': 42 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it('reads all requested star cache rows in one query', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async (db) => {
      const insert = db.prepare(
        'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
      );
      insert.run(
        'stars:example-user/one',
        JSON.stringify({ stars: 1 }),
        NOW.toISOString(),
      );
      insert.run(
        'stars:example-user/two',
        JSON.stringify({ stars: 2 }),
        NOW.toISOString(),
      );
      const prepareSpy = vi.spyOn(Database.prototype, 'prepare');
      const stars = await getGithubStars([
        'example-user/one',
        'example-user/two',
      ]);
      expect(stars).toEqual({ 'example-user/one': 1, 'example-user/two': 2 });
      const selects = prepareSpy.mock.calls
        .map(([sql]) => String(sql))
        .filter((sql) => sql.includes('FROM github_cache'));
      expect(selects).toHaveLength(1);
      expect(selects[0]).toContain('IN (?, ?)');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('shares one fetch per repository across concurrent star readers', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const pending = new Map<string, ReturnType<typeof deferred<Response>>>();
    const fetchMock = vi.fn((url: string) => {
      const key = url.split('/').slice(-2).join('/');
      let request = pending.get(key);
      if (!request) {
        request = deferred<Response>();
        pending.set(key, request);
      }
      return request.promise;
    });
    vi.stubGlobal('fetch', fetchMock);
    await withTestDb(async () => {
      const first = getGithubStars(['example-user/one', 'example-user/two']);
      const second = getGithubStars(['EXAMPLE-USER/ONE', 'example-user/two']);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      pending
        .get('example-user/one')
        ?.resolve(responseWith({ stargazers_count: 1 }));
      pending
        .get('example-user/two')
        ?.resolve(responseWith({ stargazers_count: 2 }));
      const expected = { 'example-user/one': 1, 'example-user/two': 2 };
      expect(await first).toEqual(expected);
      expect(await second).toEqual(expected);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it('serves stale stars immediately, refreshes each repo once, and keeps stale on failure', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    await withTestDb(async (db) => {
      const oldFetchedAt = new Date(
        NOW.getTime() - GITHUB_CACHE_TTL_MS - 1,
      ).toISOString();
      const insert = db.prepare(
        'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
      );
      insert.run(
        'stars:example-user/one',
        JSON.stringify({ stars: 10 }),
        oldFetchedAt,
      );
      insert.run(
        'stars:example-user/two',
        JSON.stringify({ stars: 20 }),
        oldFetchedAt,
      );

      const pending = new Map<string, ReturnType<typeof deferred<Response>>>();
      const fetchMock = vi.fn((url: string) => {
        const key = url.split('/').slice(-2).join('/');
        let request = pending.get(key);
        if (!request) {
          request = deferred<Response>();
          pending.set(key, request);
        }
        return request.promise;
      });
      vi.stubGlobal('fetch', fetchMock);
      const settled: Record<string, number>[] = [];
      const first = getGithubStars([
        'example-user/one',
        'example-user/two',
      ]).then((value) => {
        settled.push(value);
        return value;
      });
      const second = getGithubStars([
        'example-user/one',
        'example-user/two',
      ]).then((value) => {
        settled.push(value);
        return value;
      });
      await flushAsync();
      const stale = { 'example-user/one': 10, 'example-user/two': 20 };
      expect(settled).toEqual([stale, stale]);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      pending
        .get('example-user/one')
        ?.resolve(responseWith({ stargazers_count: 11 }));
      pending
        .get('example-user/two')
        ?.resolve(responseWith({ stargazers_count: 21 }));
      await flushAsync();
      const rows = db
        .prepare(
          'SELECT cache_key, payload, fetched_at FROM github_cache ORDER BY cache_key',
        )
        .all() as { cache_key: string; payload: string; fetched_at: string }[];
      expect(
        rows.map((row) => ({
          key: row.cache_key,
          payload: JSON.parse(row.payload),
          fetchedAt: row.fetched_at,
        })),
      ).toEqual([
        {
          key: 'stars:example-user/one',
          payload: { stars: 11 },
          fetchedAt: NOW.toISOString(),
        },
        {
          key: 'stars:example-user/two',
          payload: { stars: 21 },
          fetchedAt: NOW.toISOString(),
        },
      ]);
      expect(await first).toEqual(stale);
      expect(await second).toEqual(stale);

      db.prepare('UPDATE github_cache SET fetched_at = ?').run(oldFetchedAt);
      const failing = vi.fn().mockRejectedValue(new Error('network down'));
      vi.stubGlobal('fetch', failing);
      expect(await getGithubStars(['example-user/one'])).toEqual({
        'example-user/one': 11,
      });
      await flushAsync();
      const row = db
        .prepare(
          'SELECT payload, fetched_at FROM github_cache WHERE cache_key = ?',
        )
        .get('stars:example-user/one') as {
        payload: string;
        fetched_at: string;
      };
      expect(row.fetched_at).toBe(oldFetchedAt);
      expect(JSON.parse(row.payload)).toEqual({ stars: 11 });
    });
  });

  it('omits only the repo whose missing fetch fails', async () => {
    process.env.GITHUB_TOKEN = 'secret-token';
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    await withTestDb(async (db) => {
      db.prepare(
        'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
      ).run(
        'stars:example-user/one',
        JSON.stringify({ stars: 12 }),
        NOW.toISOString(),
      );
      const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
      vi.stubGlobal('fetch', fetchMock);
      expect(
        await getGithubStars(['example-user/one', 'example-user/two']),
      ).toEqual({
        'example-user/one': 12,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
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
          'example-user/rtop',
          'example-user/clutch',
          'example-user/sigrun',
          'example-user/rtop',
        ]),
      ).toEqual({ 'example-user/rtop': 3 });
      const firstInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(
        (firstInit.headers as Record<string, string>).Authorization,
      ).toBeUndefined();
    });
  });
});
