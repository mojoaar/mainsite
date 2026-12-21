import { createHmac } from 'node:crypto';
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

interface RateLimitWindow {
  count: number;
  resetAt: number;
}

// shortcut: in-process fixed window, resets on restart; move to SQLite if multi-instance
const windows = new Map<string, RateLimitWindow>();
const PRUNE_THRESHOLD = 2_048;

export function rateKey(scope: string, value: string): string {
  const digest = createHmac('sha256', getEnv().SESSION_SECRET)
    .update(value)
    .digest('hex');
  return `${scope}:${digest.slice(0, 16)}`;
}

export function rateLimitKeyCount(): number {
  return windows.size;
}

function pruneExpired(now: number): void {
  if (windows.size <= PRUNE_THRESHOLD) return;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

function evictEarliest(): void {
  let earliestKey: string | null = null;
  let earliestResetAt = Infinity;
  for (const [key, window] of windows) {
    if (window.resetAt < earliestResetAt) {
      earliestResetAt = window.resetAt;
      earliestKey = key;
    }
  }
  if (earliestKey !== null) windows.delete(earliestKey);
}

export function isRateLimited(
  key: string,
  limit: number,
  now = Date.now(),
): boolean {
  pruneExpired(now);
  const window = windows.get(key);
  if (!window || window.resetAt <= now) {
    if (window) windows.delete(key);
    return false;
  }
  return window.count >= limit;
}

export function recordRateLimitFailure(
  key: string,
  now = Date.now(),
  windowMs = RATE_LIMIT_WINDOW_MS,
): void {
  pruneExpired(now);
  const window = windows.get(key);
  if (!window || window.resetAt <= now) {
    if (!window && windows.size >= MAX_RATE_LIMIT_KEYS) evictEarliest();
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  window.count += 1;
}

export function resetRateLimits(): void {
  windows.clear();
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
