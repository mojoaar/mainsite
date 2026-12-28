import { createHmac } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '../db/client';
import { resetTestDb, withTestDb } from '../db/test-db';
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
const originalDatabasePath = process.env.DATABASE_PATH;

beforeEach(() => {
  process.env.SESSION_SECRET = TEST_SECRET;
});

afterEach(() => {
  resetRateLimits();
  resetTestDb();
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
  if (originalDatabasePath === undefined) delete process.env.DATABASE_PATH;
  else process.env.DATABASE_PATH = originalDatabasePath;
});

describe('rate limit storage', () => {
  it('caps stored keys at MAX_RATE_LIMIT_KEYS', async () => {
    await withTestDb(() => {
      const now = 1_000_000;
      for (let i = 0; i < 10_050; i += 1) {
        recordRateLimitFailure(`key-${i}`, now);
      }
      expect(rateLimitKeyCount()).toBeLessThanOrEqual(MAX_RATE_LIMIT_KEYS);
      expect(MAX_RATE_LIMIT_KEYS).toBe(10_000);
    });
  }, 30_000);

  it('evicts the entry with the earliest resetAt (tie-broken by key) when at the cap', async () => {
    await withTestDb(() => {
      const now = 1_000_000;
      recordRateLimitFailure('early-b', now, 1_000);
      recordRateLimitFailure('early-a', now, 1_000);
      for (let i = 0; i < MAX_RATE_LIMIT_KEYS - 2; i += 1) {
        recordRateLimitFailure(`key-${i}`, now);
      }
      recordRateLimitFailure('new-key', now);
      expect(rateLimitKeyCount()).toBe(MAX_RATE_LIMIT_KEYS);
      expect(isRateLimited('early-a', 1, now)).toBe(false);
      expect(isRateLimited('early-b', 1, now)).toBe(true);
      expect(isRateLimited('new-key', 1, now)).toBe(true);
    });
  }, 30_000);

  it('prunes expired entries when checking rate limits after the window', async () => {
    await withTestDb(() => {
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
  });

  it('prunes expired entries when recording a failure after the window', async () => {
    await withTestDb(() => {
      const now = 1_000_000;
      for (let i = 0; i < 2_049; i += 1) {
        recordRateLimitFailure(`key-${i}`, now);
      }
      recordRateLimitFailure('fresh-key', now + RATE_LIMIT_WINDOW_MS + 1);
      expect(rateLimitKeyCount()).toBe(1);
    });
  });

  it('clears all rows on resetRateLimits', async () => {
    await withTestDb(() => {
      const now = 1_000_000;
      recordRateLimitFailure('key-1', now);
      recordRateLimitFailure('key-2', now);
      expect(rateLimitKeyCount()).toBe(2);
      resetRateLimits();
      expect(rateLimitKeyCount()).toBe(0);
      expect(isRateLimited('key-1', 1, now)).toBe(false);
    });
  });

  it('persists rate limits across module reload and DB reopen', async () => {
    await withTestDb(async () => {
      const now = 1_000_000;
      for (let i = 0; i < 5; i += 1) {
        recordRateLimitFailure('persisted-key', now);
      }
      expect(isRateLimited('persisted-key', 5, now)).toBe(true);

      closeDb();
      vi.resetModules();
      const reloaded = await import('./rate-limit');
      expect(reloaded.isRateLimited('persisted-key', 5, now)).toBe(true);
      expect(reloaded.rateLimitKeyCount()).toBe(1);
    });
  });

  it('does not create a database file when resetRateLimits or rateLimitKeyCount is called without an open DB', () => {
    resetTestDb();
    const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-ratelimit-noop-'));
    const dbPath = path.join(dir, 'should-not-exist.db');
    try {
      process.env.DATABASE_PATH = dbPath;
      expect(rateLimitKeyCount()).toBe(0);
      resetRateLimits();
      expect(existsSync(dbPath)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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
