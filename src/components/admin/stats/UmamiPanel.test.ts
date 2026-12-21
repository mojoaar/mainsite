import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UMAMI_FETCH_TIMEOUT_MS } from '../../../services/umami';
import UmamiPanel from './UmamiPanel';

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

beforeEach(() => {
  savedEnv = {};
  for (const key of UMAMI_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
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
    expect(html).toContain('Umami data is currently unavailable.');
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
    expect(html).toContain('Umami data is currently unavailable.');
    vi.useRealTimers();
  });
});
