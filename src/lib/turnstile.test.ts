import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getTurnstileSiteKey,
  isTurnstileConfigured,
  verifyTurnstileToken,
} from './turnstile';

const KEYS = [
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'SESSION_SECRET',
  'APP_URL',
] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  process.env.SESSION_SECRET = 'x'.repeat(32);
  process.env.APP_URL = 'http://localhost:3000';
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('turnstile', () => {
  it('is unconfigured unless both keys are non-empty', () => {
    expect(isTurnstileConfigured()).toBe(false);
    expect(getTurnstileSiteKey()).toBeNull();
    process.env.TURNSTILE_SITE_KEY = 'site-key';
    expect(isTurnstileConfigured()).toBe(false);
    process.env.TURNSTILE_SECRET_KEY = '   ';
    expect(isTurnstileConfigured()).toBe(false);
  });

  it('returns true when unconfigured and false for a missing token when configured', async () => {
    await expect(verifyTurnstileToken('')).resolves.toBe(true);
    process.env.TURNSTILE_SITE_KEY = ' site-key ';
    process.env.TURNSTILE_SECRET_KEY = ' secret-key ';
    expect(isTurnstileConfigured()).toBe(true);
    expect(getTurnstileSiteKey()).toBe('site-key');
    await expect(verifyTurnstileToken('')).resolves.toBe(false);
  });

  it('posts verification to Cloudflare and requires success true', async () => {
    process.env.TURNSTILE_SITE_KEY = 'site-key';
    process.env.TURNSTILE_SECRET_KEY = 'secret-key';
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyTurnstileToken('token-1', '1.2.3.4')).resolves.toBe(
      true,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'content-type': 'application/x-www-form-urlencoded',
    });
    expect((init.body as URLSearchParams).toString()).toBe(
      'secret=secret-key&response=token-1&remoteip=1.2.3.4',
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails closed on HTTP errors, unsuccessful payloads, and network errors', async () => {
    process.env.TURNSTILE_SITE_KEY = 'site-key';
    process.env.TURNSTILE_SECRET_KEY = 'secret-key';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('error', { status: 500 })),
    );
    await expect(verifyTurnstileToken('token')).resolves.toBe(false);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ success: false }), { status: 200 }),
        ),
    );
    await expect(verifyTurnstileToken('token')).resolves.toBe(false);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
    await expect(verifyTurnstileToken('token')).resolves.toBe(false);
  });
});
