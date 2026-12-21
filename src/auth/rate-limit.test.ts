import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_RATE_LIMIT_KEYS,
  RATE_LIMIT_WINDOW_MS,
  isRateLimited,
  rateKey,
  rateLimitKeyCount,
  recordRateLimitFailure,
  resetRateLimits,
} from './rate-limit';

afterEach(() => {
  resetRateLimits();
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
});
