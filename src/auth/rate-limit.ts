export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const PASSWORD_IP_LIMIT = 10;
export const PASSWORD_USER_LIMIT = 5;
export const SECOND_FACTOR_IP_LIMIT = 10;
export const SECOND_FACTOR_SESSION_LIMIT = 5;

interface RateLimitWindow {
  count: number;
  resetAt: number;
}

// shortcut: in-process fixed window, resets on restart; move to SQLite if multi-instance
const windows = new Map<string, RateLimitWindow>();

export function isRateLimited(
  key: string,
  limit: number,
  now = Date.now(),
): boolean {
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
  const window = windows.get(key);
  if (!window || window.resetAt <= now) {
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
