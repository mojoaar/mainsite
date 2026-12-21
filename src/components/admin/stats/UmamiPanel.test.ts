import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UMAMI_FETCH_TIMEOUT_MS } from '../../../services/umami';
import UmamiPanel, { umamiUnavailableMessage } from './UmamiPanel';

const UMAMI_KEYS = [
  'UMAMI_SCRIPT_URL',
  'UMAMI_WEBSITE_ID',
  'UMAMI_API_URL',
  'UMAMI_API_KEY',
] as const;

type UmamiKey = (typeof UMAMI_KEYS)[number];

let savedEnv: Partial<Record<UmamiKey, string | undefined>> = {};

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
        return jsonResponse({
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
        });
      }
      if (url.pathname.endsWith('/metrics')) {
        if (url.searchParams.get('type') === 'path') {
          return jsonResponse([
            { t: 'path', x: '/', y: 120 },
            { t: 'path', x: '/projects', y: 45 },
          ]);
        }
        if (url.searchParams.get('type') === 'referrer') {
          return jsonResponse([
            { t: 'referrer', x: 'https://news.example', y: 30 },
          ]);
        }
      }
      return jsonResponse({ error: 'not found' }, 404);
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function setApiEnv(): void {
  process.env.UMAMI_API_URL = 'https://analytics.example.test';
  process.env.UMAMI_API_KEY = 'test-api-key';
  process.env.UMAMI_WEBSITE_ID = 'site-123';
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
  vi.unstubAllGlobals();
  warnSpy.mockRestore();
  for (const key of UMAMI_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv = {};
});

describe('UmamiPanel', () => {
  it('renders the not-configured note with a hyphen when Umami is absent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('fetch should not be called');
      }),
    );
    const element = await UmamiPanel({ range: '24h' });
    const html = renderToStaticMarkup(element);
    expect(html).toContain(
      'Umami not configured - built-in stats are shown above.',
    );
    expect(html).not.toContain('\u2014');
    expect(html).toContain('Umami');
    expect(html).not.toContain('Pageviews');
  });

  it('renders overview cards, top pages, and referrers when configured', async () => {
    setApiEnv();
    const fetchMock = mockUmamiFetch();
    const element = await UmamiPanel({ range: '7d' });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Umami');
    expect(html).toContain('Pageviews');
    expect(html).toContain('15,171');
    expect(html).toContain('Visitors');
    expect(html).toContain('4,415');
    expect(html).toContain('Top pages');
    expect(html).toContain('/projects');
    expect(html).toContain('Referrers');
    expect(html).toContain('https://news.example');
    expect(html).not.toContain('Umami not configured');
    expect(html).not.toContain('\u2014');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const kinds = fetchMock.mock.calls.map(([rawUrl]) => {
      const url = new URL(String(rawUrl));
      if (url.pathname.endsWith('/stats')) return 'stats';
      return url.searchParams.get('type') ?? '';
    });
    expect(kinds.sort()).toEqual(['path', 'referrer', 'stats']);
    const firstUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(firstUrl.searchParams.get('endAt')).toBeTruthy();
    expect(firstUrl.searchParams.get('startAt')).toBeTruthy();
  });

  it('renders an inline unavailable message when Umami fails', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream down', { status: 500 })),
    );
    const element = await UmamiPanel({ range: '24h' });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('Umami');
    expect(html).toContain(
      'Umami data is currently unavailable - Umami returned HTTP 500. Check the Umami service.',
    );
    expect(html).not.toContain('test-api-key');
    expect(html).not.toContain('analytics.example.test');
    expect(html).not.toContain('\u2014');
  });

  it('renders an unavailable message when a stalled fetch is aborted', async () => {
    setApiEnv();
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      ),
    );

    const pending = UmamiPanel({ range: '24h' }).then((element) =>
      renderToStaticMarkup(element),
    );
    await vi.advanceTimersByTimeAsync(UMAMI_FETCH_TIMEOUT_MS + 1000);
    const html = await pending;
    expect(html).toContain(
      'Umami data is currently unavailable - Umami did not respond in time. Check UMAMI_API_URL and network access.',
    );
    vi.useRealTimers();
  });

  it('renders an API key rejection message without exposing secrets', async () => {
    setApiEnv();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unauthorized', { status: 401 })),
    );
    const element = await UmamiPanel({ range: '24h' });
    const html = renderToStaticMarkup(element);

    expect(html).toContain(
      'Umami data is currently unavailable - the API key was rejected. Check UMAMI_API_KEY.',
    );
    expect(html).not.toContain('test-api-key');
    expect(html).not.toContain('analytics.example.test');
    expect(html).not.toContain('\u2014');
  });

  it.each([
    [
      { reason: 'unauthorized' as const },
      'the API key was rejected. Check UMAMI_API_KEY.',
    ],
    [
      { reason: 'forbidden' as const },
      'access was denied. Check the API key permissions and UMAMI_WEBSITE_ID.',
    ],
    [
      { reason: 'not_found' as const },
      'the website or API path was not found. Check UMAMI_API_URL and UMAMI_WEBSITE_ID.',
    ],
    [
      { reason: 'rate_limited' as const },
      'Umami is rate limiting requests. Try again shortly.',
    ],
    [
      { reason: 'upstream_error' as const },
      'Umami returned an error. Check the Umami service.',
    ],
    [
      { reason: 'upstream_error' as const, upstreamStatus: 503 },
      'Umami returned HTTP 503. Check the Umami service.',
    ],
    [{ reason: 'invalid_url' as const }, 'UMAMI_API_URL is not a valid URL.'],
    [
      { reason: 'timeout' as const },
      'Umami did not respond in time. Check UMAMI_API_URL and network access.',
    ],
    [
      { reason: 'network' as const },
      'Umami could not be reached. Check UMAMI_API_URL and network access.',
    ],
    [
      { reason: 'bad_response' as const },
      'Umami returned an unexpected response. Check UMAMI_API_URL points to the API (https://host/api or https://api.umami.is/v1).',
    ],
  ])('maps %o to a specific message', (details, expected) => {
    const message = umamiUnavailableMessage(details);
    expect(message).toContain(expected);
    expect(message).not.toContain('\u2014');
  });

  it('falls back to the generic message when details are missing', () => {
    expect(umamiUnavailableMessage(null)).toBe(
      'Umami data is currently unavailable.',
    );
  });
});
