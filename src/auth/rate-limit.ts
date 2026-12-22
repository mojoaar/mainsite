import { asc, count, eq, lte } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { getDb, hasOpenDb } from '../db/client';
import { rateLimits } from '../db/schema';
import { getEnv } from '../lib/env';

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const MAX_RATE_LIMIT_KEYS = 10_000;
export const PASSWORD_IP_LIMIT = 10;
export const PASSWORD_USER_LIMIT = 5;
export const SECOND_FACTOR_IP_LIMIT = 10;
export const SECOND_FACTOR_SESSION_LIMIT = 5;
export const ENROLL_CONFIRM_SESSION_LIMIT = SECOND_FACTOR_SESSION_LIMIT;
export const ENROLL_CONFIRM_IP_LIMIT = SECOND_FACTOR_IP_LIMIT;
export const REENROLL_CONFIRM_USER_LIMIT = SECOND_FACTOR_SESSION_LIMIT;
export const REENROLL_CONFIRM_IP_LIMIT = SECOND_FACTOR_IP_LIMIT;
export const REAUTH_USER_LIMIT = PASSWORD_USER_LIMIT;
export const REAUTH_IP_LIMIT = PASSWORD_IP_LIMIT;

export function rateKey(scope: string, value: string): string {
  const digest = createHmac('sha256', getEnv().SESSION_SECRET)
    .update(value)
    .digest('hex');
  return `${scope}:${digest.slice(0, 16)}`;
}

export function rateLimitKeyCount(): number {
  if (!hasOpenDb()) return 0;
  const row = getDb().select({ count: count() }).from(rateLimits).get();
  return row?.count ?? 0;
}

export function isRateLimited(
  key: string,
  limit: number,
  now = Date.now(),
): boolean {
  const db = getDb();
  return db.transaction((tx) => {
    tx.delete(rateLimits).where(lte(rateLimits.resetAt, now)).run();
    const row = tx
      .select({ count: rateLimits.count })
      .from(rateLimits)
      .where(eq(rateLimits.key, key))
      .get();
    return row ? row.count >= limit : false;
  });
}

export function recordRateLimitFailure(
  key: string,
  now = Date.now(),
  windowMs = RATE_LIMIT_WINDOW_MS,
): void {
  const db = getDb();
  db.transaction((tx) => {
    tx.delete(rateLimits).where(lte(rateLimits.resetAt, now)).run();
    const existing = tx
      .select({ count: rateLimits.count })
      .from(rateLimits)
      .where(eq(rateLimits.key, key))
      .get();
    if (!existing) {
      const total =
        tx.select({ count: count() }).from(rateLimits).get()?.count ?? 0;
      if (total >= MAX_RATE_LIMIT_KEYS) {
        const earliest = tx
          .select({ key: rateLimits.key })
          .from(rateLimits)
          .orderBy(asc(rateLimits.resetAt), asc(rateLimits.key))
          .limit(1)
          .get();
        if (earliest) {
          tx.delete(rateLimits).where(eq(rateLimits.key, earliest.key)).run();
        }
      }
      tx.insert(rateLimits)
        .values({ key, count: 1, resetAt: now + windowMs })
        .run();
      return;
    }
    tx.update(rateLimits)
      .set({ count: existing.count + 1 })
      .where(eq(rateLimits.key, key))
      .run();
  });
}

export function resetRateLimits(): void {
  if (!hasOpenDb()) return;
  getDb().delete(rateLimits).run();
}

export function clientIpFromHeaders(headers: Headers, hops: number): string {
  if (!Number.isInteger(hops) || hops <= 0) return 'unknown';
  const forwarded = headers.get('x-forwarded-for');
  if (!forwarded) return 'unknown';
  const entries = forwarded
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length < hops) return 'unknown';
  return entries[entries.length - hops];
}
