import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../lib/errors';
import {
  getUmamiOverview,
  getUmamiPages,
  getUmamiReport,
  getUmamiScriptConfig,
  isUmamiApiConfigured,
  isUmamiScriptConfigured,
  umamiFailureDetails,
  UMAMI_FETCH_TIMEOUT_MS,
} from './umami';
import { rangeMs } from './stats';

const UMAMI_KEYS = [
  'UMAMI_SCRIPT_URL',
  'UMAMI_WEBSITE_ID',
  'UMAMI_API_URL',
  'UMAMI_API_KEY',
] as const;

type UmamiKey = (typeof UMAMI_KEYS)[number];

let savedEnv: Partial<Record<UmamiKey, string | undefined>> = {};

const NOW = 1_700_000_000_000;
const API_URL = 'https://analytics.example.test/';
const API_KEY = 'umami-api-key-for-tests';
const WEBSITE_ID = 'site-123';

const statsPayload = {
  pageviews: 15171,
  visitors: 4415,
  visits: 5680,
  bounces: 3567,
  totaltime: 809968,
  comparison: {
    pageviews: 38675,
    visitors: 10568,
    visits: 14595,
    bounces: 9364,
    totaltime: 2182387,
  },
};

const pathPayload = [
  { t: 'path', x: '/', y: 120 },
  { t: 'path', x: '/projects', y: 45 },
];

const referrerPayload = [
  { t: 'referrer', x: 'https://news.example', y: 30 },
  { t: 'referrer', x: null, y: 12 },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockUmamiFetch() {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      void init;
      const url = new URL(String(input));
      if (url.pathname.endsWith('/stats')) {
        return jsonResponse(statsPayload);
      }
      if (url.pathname.endsWith('/metrics')) {
        if (url.searchParams.get('type') === 'path') {
          return jsonResponse(pathPayload);
        }
        if (url.searchParams.get('type') === 'referrer') {
          return jsonResponse(referrerPayload);
        }
      }
      return jsonResponse({ error: 'not found' }, 404);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function setApiEnv(): void {
  process.env.UMAMI_API_URL = API_URL;
  process.env.UMAMI_API_KEY = API_KEY;
  process.env.UMAMI_WEBSITE_ID = WEBSITE_ID;
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  savedEnv = {};
  for (const key of UMAMI_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  warnSpy.mockRestore();
  for (const key of UMAMI_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv = {};
});

describe('Umami configuration helpers', () => {
  it('treats absent, empty, and whitespace-only values as unconfigured', () => {
    expect(isUmamiScriptConfigured()).toBe(false);
    expect(isUmamiApiConfigured()).toBe(false);
    expect(getUmamiScriptConfig()).toBeNull();

    process.env.UMAMI_SCRIPT_URL = '   ';
    process.env.UMAMI_WEBSITE_ID = 'site-123';
    process.env.UMAMI_API_URL = '';
    process.env.UMAMI_API_KEY = '  ';
    expect(isUmamiScriptConfigured()).toBe(false);
    expect(isUmamiApiConfigured()).toBe(false);
    expect(getUmamiScriptConfig()).toBeNull();

    process.env.UMAMI_SCRIPT_URL = 'https://analytics.example.test/script.js';
    process.env.UMAMI_WEBSITE_ID = '  ';
    expect(isUmamiScriptConfigured()).toBe(false);
  });

  it('requires both script vars and both API vars, trimming whitespace', () => {
    process.env.UMAMI_SCRIPT_URL =
      '  https://analytics.example.test/script.js  ';
    process.env.UMAMI_WEBSITE_ID = ' site-123 ';
    process.env.UMAMI_API_URL = ' https://analytics.example.test ';
    process.env.UMAMI_API_KEY = ' key ';

    expect(isUmamiScriptConfigured()).toBe(true);
    expect(isUmamiApiConfigured()).toBe(true);
    expect(getUmamiScriptConfig()).toEqual({
      scriptUrl: 'https://analytics.example.test/script.js',
      websiteId: 'site-123',
    });
  });
});

describe('Umami service', () => {
  it('rejects with umami_not_configured when API settings are absent', async () => {
    await expect(getUmamiOverview('24h')).rejects.toMatchObject({
      name: 'AppError',
      code: 'umami_not_configured',
      status: 503,
      message: 'Umami is not configured',
    });
    await expect(getUmamiPages('7d')).rejects.toBeInstanceOf(AppError);
    await expect(getUmamiPages('7d')).rejects.toMatchObject({
      code: 'umami_not_configured',
      status: 503,
      message: 'Umami is not configured',
    });
  });

  it.each(['24h', '7d', '30d'] as const)(
    'returns normalized overview for the %s range with verified startAt/endAt',
    async (range) => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      setApiEnv();
      const fetchMock = mockUmamiFetch();

      const overview = await getUmamiOverview(range);
      expect(overview).toEqual({
        pageviews: 15171,
        visitors: 4415,
        visits: 5680,
        bounces: 3567,
        totaltime: 809968,
        topPages: [
          { label: '/', count: 120 },
          { label: '/projects', count: 45 },
        ],
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const [rawUrl, init] of fetchMock.mock.calls) {
        const url = new URL(String(rawUrl));
        expect(url.origin).toBe('https://analytics.example.test');
        expect(url.pathname.startsWith('/api/websites/site-123/')).toBe(true);
        expect(url.searchParams.get('startAt')).toBe(
          String(NOW - rangeMs(range)),
        );
        expect(url.searchParams.get('endAt')).toBe(String(NOW));
        expect(init?.headers).toMatchObject({
          Authorization: `Bearer ${API_KEY}`,
        });
      }
      const statsUrl = new URL(String(fetchMock.mock.calls[0][0]));
      expect(statsUrl.pathname).toBe('/api/websites/site-123/stats');
      const metricsUrl = new URL(String(fetchMock.mock.calls[1][0]));
      expect(metricsUrl.pathname).toBe('/api/websites/site-123/metrics');
      expect(metricsUrl.searchParams.get('type')).toBe('path');
      expect(metricsUrl.searchParams.get('limit')).toBe('10');
    },
  );

  it('returns normalized top pages and referrers with null labels mapped to direct', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    setApiEnv();
    const fetchMock = mockUmamiFetch();

    const pages = await getUmamiPages('7d');
    expect(pages).toEqual({
      topPages: [
        { label: '/', count: 120 },
        { label: '/projects', count: 45 },
      ],
      referrers: [
        { label: 'https://news.example', count: 30 },
        { label: '(direct)', count: 12 },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const types = fetchMock.mock.calls.map(([rawUrl]) =>
      new URL(String(rawUrl)).searchParams.get('type'),
    );
    expect(types).toEqual(['path', 'referrer']);
    for (const [rawUrl] of fetchMock.mock.calls) {
      const url = new URL(String(rawUrl));
      expect(url.searchParams.get('startAt')).toBe(String(NOW - rangeMs('7d')));
      expect(url.searchParams.get('endAt')).toBe(String(NOW));
    }
  });

  it('fetches stats, path metrics, and referrers once in getUmamiReport', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    setApiEnv();
    const fetchMock = mockUmamiFetch();

    const report = await getUmamiReport('24h');
    expect(report).toEqual({
      overview: {
        pageviews: 15171,
        visitors: 4415,
        visits: 5680,
        bounces: 3567,
        totaltime: 809968,
        topPages: [
          { label: '/', count: 120 },
          { label: '/projects', count: 45 },
        ],
      },
      pages: {
        topPages: [
          { label: '/', count: 120 },
          { label: '/projects', count: 45 },
        ],
        referrers: [
          { label: 'https://news.example', count: 30 },
          { label: '(direct)', count: 12 },
        ],
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const kinds = fetchMock.mock.calls.map(([rawUrl]) => {
      const url = new URL(String(rawUrl));
      if (url.pathname.endsWith('/stats')) return 'stats';
      return url.searchParams.get('type') ?? '';
    });
    expect(kinds.sort()).toEqual(['path', 'referrer', 'stats']);
    for (const [rawUrl] of fetchMock.mock.calls) {
      const url = new URL(String(rawUrl));
      expect(url.searchParams.get('startAt')).toBe(
        String(NOW - rangeMs('24h')),
      );
      expect(url.searchParams.get('endAt')).toBe(String(NOW));
    }
  });

  it('maps non-OK HTTP responses to umami_unavailable without leaking secrets', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream failure', { status: 500 })),
    );

    const error = await getUmamiOverview('24h').catch((caught) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      message: 'Umami is unavailable',
      details: { reason: 'upstream_error', upstreamStatus: 500 },
    });
    expect(String(error.message)).not.toContain(API_KEY);
    expect(String(error.message)).not.toContain(API_URL);
    expect(umamiFailureDetails(error)).toEqual({
      reason: 'upstream_error',
      upstreamStatus: 500,
    });
  });

  it('maps malformed JSON to umami_unavailable', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('{not-json', {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    await expect(getUmamiOverview('24h')).rejects.toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      message: 'Umami is unavailable',
      details: { reason: 'bad_response' },
    });
  });

  it('maps an unexpected response shape to umami_unavailable', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({ pageviews: 'many', visitors: 2, topPages: [] }),
      ),
    );

    await expect(getUmamiOverview('24h')).rejects.toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      message: 'Umami is unavailable',
      details: { reason: 'bad_response' },
    });
  });

  it('maps network failures to umami_unavailable', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('connection refused');
      }),
    );

    await expect(getUmamiPages('24h')).rejects.toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      message: 'Umami is unavailable',
      details: { reason: 'network' },
    });
  });

  it('aborts a stalled upstream fetch in bounded time as umami_unavailable', async () => {
    vi.useFakeTimers();
    setApiEnv();
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const pending = getUmamiOverview('24h');
    const assertion = expect(pending).rejects.toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      details: { reason: 'timeout' },
    });
    await vi.advanceTimersByTimeAsync(UMAMI_FETCH_TIMEOUT_MS + 1000);
    await assertion;
    expect(fetchMock).toHaveBeenCalled();
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [500, 'upstream_error'],
    [503, 'upstream_error'],
  ] as const)(
    'classifies HTTP %i as %s with the upstream status',
    async (status, reason) => {
      setApiEnv();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('failure', { status })),
      );

      const error = await getUmamiOverview('24h').catch((caught) => caught);
      expect(error).toMatchObject({
        code: 'umami_unavailable',
        status: 502,
        message: 'Umami is unavailable',
        details: { reason, upstreamStatus: status },
      });
      expect(JSON.stringify(error)).not.toContain(API_KEY);
      expect(JSON.stringify(error)).not.toContain(API_URL);
    },
  );

  it('maps an invalid API URL to invalid_url', async () => {
    setApiEnv();
    process.env.UMAMI_API_URL = 'not a url';
    const fetchMock = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await expect(getUmamiOverview('24h')).rejects.toMatchObject({
      code: 'umami_unavailable',
      status: 502,
      details: { reason: 'invalid_url' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a TimeoutError fetch rejection to timeout', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('The operation timed out', 'TimeoutError');
      }),
    );

    await expect(getUmamiPages('24h')).rejects.toMatchObject({
      code: 'umami_unavailable',
      details: { reason: 'timeout' },
    });
  });

  it('logs one safe structured warning per failed operation and never logs secrets', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('failure', { status: 401 })),
    );

    await expect(getUmamiReport('24h')).rejects.toMatchObject({
      details: { reason: 'unauthorized' },
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const line = String(warnSpy.mock.calls[0][0]);
    expect(JSON.parse(line)).toEqual({
      category: 'umami_failure',
      operation: 'report',
      reason: 'unauthorized',
      upstreamStatus: 401,
    });
    expect(line).not.toContain(API_KEY);
    expect(line).not.toContain(API_URL);
    expect(line).not.toContain(WEBSITE_ID);
  });

  it('does not log expected not-configured failures', async () => {
    await expect(getUmamiOverview('24h')).rejects.toMatchObject({
      code: 'umami_not_configured',
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('extracts failure details only from umami_unavailable errors', () => {
    expect(umamiFailureDetails(new AppError('other', 500, 'Error'))).toBeNull();
    expect(umamiFailureDetails(null)).toBeNull();
    expect(
      umamiFailureDetails(
        new AppError('umami_unavailable', 502, 'Umami is unavailable', {
          reason: 'bogus',
        }),
      ),
    ).toBeNull();
    expect(
      umamiFailureDetails(
        new AppError('umami_unavailable', 502, 'Umami is unavailable', {
          reason: 'bad_response',
        }),
      ),
    ).toEqual({ reason: 'bad_response' });
  });
});
