import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTestDb, withTestDb } from '../../../../db/test-db';
import {
  insertResourceSample,
  type ResourceSampleInput,
} from '../../../../lib/resources';
import { createApiToken } from '../../../../services/tokens';
import type { Actor } from '../../../../services/types';
import { GET as overviewGet } from './overview/route';
import { GET as pagesGet } from './pages/route';
import { GET as resourcesGet } from './resources/route';
import { GET as storageGet } from './storage/route';

const adminActor: Actor = { type: 'session', id: '1' };
const HOUR_MS = 3_600_000;

const UMAMI_KEYS = [
  'UMAMI_SCRIPT_URL',
  'UMAMI_WEBSITE_ID',
  'UMAMI_API_URL',
  'UMAMI_API_KEY',
] as const;

type UmamiKey = (typeof UMAMI_KEYS)[number];

let savedEnv: Partial<Record<UmamiKey, string | undefined>> = {};

interface Tokens {
  readToken: string;
  writeToken: string;
}

async function seedTokens(): Promise<Tokens> {
  const read = await createApiToken(
    { name: 'Stats Reader', scope: 'read' },
    adminActor,
  );
  const write = await createApiToken(
    { name: 'Stats Writer', scope: 'write' },
    adminActor,
  );
  return { readToken: read.token, writeToken: write.token };
}

function makeRequest(path: string, token?: string): Request {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(`http://localhost${path}`, { method: 'GET', headers });
}

function sample(ts: number): ResourceSampleInput {
  return {
    ts,
    cpuPercent: 2,
    memoryUsedBytes: 2048,
    memoryLimitBytes: 4096,
    dataUsedBytes: 4096,
    databaseBytes: 2048,
    walBytes: 1024,
    shmBytes: 1024,
    otherDataBytes: 0,
    uptimeSeconds: 100,
    networkIngressBps: 100,
    networkEgressBps: 50,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockUmamiFetch() {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL): Promise<Response> => {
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
          return jsonResponse([{ t: 'path', x: '/', y: 120 }]);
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

beforeEach(() => {
  savedEnv = {};
  for (const key of UMAMI_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetTestDb();
  for (const key of UMAMI_KEYS) {
    const value = savedEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv = {};
});

describe('API v1 stats', () => {
  it('requires bearer auth for every stats route', async () => {
    await withTestDb(async () => {
      for (const handler of [resourcesGet, storageGet, overviewGet, pagesGet]) {
        const response = await handler(makeRequest('/api/v1/stats/test'));
        expect(response.status).toBe(401);
        const body = await response.json();
        expect(Object.keys(body)).toEqual(['error']);
        expect(Object.keys(body.error)).toEqual(['code', 'message']);
        expect(body.error.code).toBe('unauthorized');
      }
    });
  });

  it('returns resource stats for read and write tokens with range filtering', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const now = Date.now();
      insertResourceSample(sample(now - 48 * HOUR_MS));
      insertResourceSample(sample(now));

      const read = await resourcesGet(
        makeRequest('/api/v1/stats/resources', tokens.readToken),
      );
      expect(read.status).toBe(200);
      expect(read.headers.get('cache-control')).toBe('no-store');
      const body = await read.json();
      expect(body).toHaveProperty('current');
      expect(body).toHaveProperty('sampler');
      expect(body).toHaveProperty('history');
      expect(body).toHaveProperty('storage');
      expect(body).toHaveProperty('volumeFreeBytes');
      expect(body.history).toHaveLength(1);
      expect(body.current.ts).toBe(now);

      const week = await resourcesGet(
        makeRequest('/api/v1/stats/resources?range=7d', tokens.readToken),
      );
      expect(week.status).toBe(200);
      expect((await week.json()).history).toHaveLength(2);

      const write = await resourcesGet(
        makeRequest('/api/v1/stats/resources?range=24h', tokens.writeToken),
      );
      expect(write.status).toBe(200);

      const invalid = await resourcesGet(
        makeRequest('/api/v1/stats/resources?range=1y', tokens.readToken),
      );
      expect(invalid.status).toBe(422);
      expect((await invalid.json()).error.code).toBe('validation_error');
    });
  });

  it('returns storage breakdown for read tokens', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const response = await storageGet(
        makeRequest('/api/v1/stats/storage', tokens.readToken),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.storage).not.toBeNull();
      expect(Array.isArray(body.storage.items)).toBe(true);
      expect(body.volumeFreeBytes === null || body.volumeFreeBytes >= 0).toBe(
        true,
      );
    });
  });

  it('returns 503 umami_not_configured for overview and pages when Umami is absent', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      for (const [handler, path] of [
        [overviewGet, '/api/v1/stats/overview'],
        [pagesGet, '/api/v1/stats/pages'],
      ] as const) {
        const response = await handler(makeRequest(path, tokens.readToken));
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({
          error: {
            code: 'umami_not_configured',
            message: 'Umami is not configured',
          },
        });
      }
    });
  });

  it('returns normalized Umami overview and pages when configured', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      process.env.UMAMI_API_URL = 'https://analytics.example.test';
      process.env.UMAMI_API_KEY = 'test-api-key';
      process.env.UMAMI_WEBSITE_ID = 'site-123';
      mockUmamiFetch();

      const overview = await overviewGet(
        makeRequest('/api/v1/stats/overview?range=7d', tokens.readToken),
      );
      expect(overview.status).toBe(200);
      expect(await overview.json()).toEqual({
        pageviews: 15171,
        visitors: 4415,
        visits: 5680,
        bounces: 3567,
        totaltime: 809968,
        topPages: [{ label: '/', count: 120 }],
      });

      const pages = await pagesGet(
        makeRequest('/api/v1/stats/pages?range=30d', tokens.writeToken),
      );
      expect(pages.status).toBe(200);
      expect(await pages.json()).toEqual({
        topPages: [{ label: '/', count: 120 }],
        referrers: [{ label: 'https://news.example', count: 30 }],
      });
    });
  });

  it('validates range before calling Umami', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      const response = await overviewGet(
        makeRequest('/api/v1/stats/overview?range=90d', tokens.readToken),
      );
      expect(response.status).toBe(422);
      expect((await response.json()).error.code).toBe('validation_error');
    });
  });

  it('passes umami_unavailable through with 502 when the upstream fails', async () => {
    await withTestDb(async () => {
      const tokens = await seedTokens();
      process.env.UMAMI_API_URL = 'https://analytics.example.test';
      process.env.UMAMI_API_KEY = 'test-api-key';
      process.env.UMAMI_WEBSITE_ID = 'site-123';
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('down', { status: 502 })),
      );

      const response = await pagesGet(
        makeRequest('/api/v1/stats/pages', tokens.readToken),
      );
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        error: {
          code: 'umami_unavailable',
          message: 'Umami is unavailable',
          details: { reason: 'upstream_error', upstreamStatus: 502 },
        },
      });
    });
  });
});
