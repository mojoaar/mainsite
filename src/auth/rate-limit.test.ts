import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_RATE_LIMIT_KEYS,
  RATE_LIMIT_WINDOW_MS,
  isRateLimited,
  rateKey,
  rateLimitKeyCount,
  recordRateLimitFailure,
  resetRateLimits,
} from './rate-limit';

const TEST_SECRET = 'rate-limit-test-secret-0123456789';
const originalSessionSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.SESSION_SECRET = TEST_SECRET;
});

afterEach(() => {
  resetRateLimits();
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
});

describe('rate limit storage', () => {
  it('caps stored keys at MAX_RATE_LIMIT_KEYS', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10_050; i += 1) {
      recordRateLimitFailure(`key-${i}`, now);
    }
    expect(rateLimitKeyCount()).toBeLessThanOrEqual(MAX_RATE_LIMIT_KEYS);
    expect(MAX_RATE_LIMIT_KEYS).toBe(10_000);
  });

  it('evicts the entry with the earliest resetAt when at the cap', () => {
    const now = 1_000_000;
    recordRateLimitFailure('early', now, 1_000);
    for (let i = 0; i < MAX_RATE_LIMIT_KEYS - 1; i += 1) {
      recordRateLimitFailure(`key-${i}`, now);
    }
    recordRateLimitFailure('new-key', now);
    expect(rateLimitKeyCount()).toBe(MAX_RATE_LIMIT_KEYS);
    expect(isRateLimited('early', 1, now)).toBe(false);
    expect(isRateLimited('new-key', 1, now)).toBe(true);
  });

  it('prunes expired entries when checking rate limits after the window', () => {
    const now = 1_000_000;
    for (let i = 0; i < 2_049; i += 1) {
      recordRateLimitFailure(`key-${i}`, now);
    }
    expect(rateLimitKeyCount()).toBe(2_049);
    expect(isRateLimited('new-key', 10, now + RATE_LIMIT_WINDOW_MS + 1)).toBe(
      false,
    );
    expect(rateLimitKeyCount()).toBe(0);
  });

  it('prunes expired entries when recording a failure after the window', () => {
    const now = 1_000_000;
    for (let i = 0; i < 2_049; i += 1) {
      recordRateLimitFailure(`key-${i}`, now);
    }
    recordRateLimitFailure('fresh-key', now + RATE_LIMIT_WINDOW_MS + 1);
    expect(rateLimitKeyCount()).toBe(1);
  });

  it('hashes usernames and tokens in rate limit keys', () => {
    const key = rateKey('password:user', 'SomeUser');
    expect(key.startsWith('password:user:')).toBe(true);
    expect(key).not.toContain('SomeUser');
    expect(key).not.toContain('someuser');
    expect(rateKey('password:user', 'SomeUser')).toBe(key);
  });

  it('keys with an HMAC-SHA256 digest of the value', () => {
    const digest = createHmac('sha256', TEST_SECRET)
      .update('SomeUser')
      .digest('hex');
    expect(rateKey('password:user', 'SomeUser')).toBe(
      `password:user:${digest.slice(0, 16)}`,
    );
  });

  it('produces a different key under a different secret', () => {
    const first = rateKey('password:user', 'SomeUser');
    process.env.SESSION_SECRET = 'another-secret-0123456789012345678901';
    expect(rateKey('password:user', 'SomeUser')).not.toBe(first);
  });
});
