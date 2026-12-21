import { createHmac, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { adminUsers, sessions } from '../db/schema';
import { getEnv } from '../lib/env';
import { AppError } from '../lib/errors';

export const ADMIN_SESSION_COOKIE = 'admin_session';

const PENDING_SESSION_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;

export const SESSION_TOUCH_INTERVAL_MS = 60_000;

export interface SessionInfo {
  userId: number;
  username: string;
  pending: boolean;
}

interface SessionRow {
  sessionId: number;
  userId: number;
  pending: boolean;
  expiresAt: string;
  lastSeenAt: string | null;
  username: string;
}

function hashToken(token: string): string {
  const { SESSION_SECRET } = getEnv();
  return createHmac('sha256', SESSION_SECRET).update(token).digest('hex');
}

export function sessionCookieOptions(maxAgeSeconds = SESSION_TTL_SECONDS): {
  httpOnly: true;
  sameSite: 'lax';
  secure: boolean;
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: getEnv().APP_URL.startsWith('https:'),
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

export async function createSession(
  userId: number,
  opts: { pending?: boolean } = {},
): Promise<{ token: string; expiresAt: string }> {
  const pending = opts.pending === true;
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(
    now + (pending ? PENDING_SESSION_TTL_MS : SESSION_TTL_MS),
  ).toISOString();
  getDb()
    .insert(sessions)
    .values({
      tokenHash: hashToken(token),
      userId,
      pending,
      createdAt,
      lastSeenAt: createdAt,
      expiresAt,
    })
    .run();
  return { token, expiresAt };
}

function findSession(token: string): SessionRow | null {
  const row = getDb()
    .select({
      sessionId: sessions.id,
      userId: sessions.userId,
      pending: sessions.pending,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      username: adminUsers.username,
    })
    .from(sessions)
    .innerJoin(adminUsers, eq(sessions.userId, adminUsers.id))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();
  return row ?? null;
}

function toSessionInfo(row: SessionRow): SessionInfo {
  return {
    userId: row.userId,
    username: row.username,
    pending: Boolean(row.pending),
  };
}

export function peekSessionToken(
  token: string | undefined | null,
): SessionInfo | null {
  if (!token) return null;
  const row = findSession(token);
  if (!row) return null;
  const expiresAtMs = Date.parse(row.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) return null;
  return toSessionInfo(row);
}

export function verifySessionToken(
  token: string | undefined | null,
): SessionInfo | null {
  if (!token) return null;
  const db = getDb();
  const row = findSession(token);
  if (!row) return null;

  const now = Date.now();
  const expiresAtMs = Date.parse(row.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= now) {
    db.delete(sessions).where(eq(sessions.id, row.sessionId)).run();
    return null;
  }

  const pending = Boolean(row.pending);
  const lastSeenMs = row.lastSeenAt ? Date.parse(row.lastSeenAt) : NaN;
  const shouldTouch =
    !Number.isFinite(lastSeenMs) ||
    now - lastSeenMs >= SESSION_TOUCH_INTERVAL_MS;
  if (!pending && shouldTouch) {
    db.update(sessions)
      .set({
        lastSeenAt: new Date(now).toISOString(),
        expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
      })
      .where(eq(sessions.id, row.sessionId))
      .run();
  }
  return toSessionInfo(row);
}

export function revokeSession(token: string | undefined | null): void {
  if (!token) return;
  getDb()
    .delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

export function revokeAllSessions(userId: number): void {
  getDb().delete(sessions).where(eq(sessions.userId, userId)).run();
}

export async function promoteSession(
  token: string,
): Promise<{ token: string; expiresAt: string }> {
  if (!token) {
    throw new AppError('invalid_session', 401, 'Invalid session');
  }
  const db = getDb();
  const row = db
    .select({
      id: sessions.id,
      userId: sessions.userId,
      pending: sessions.pending,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();
  if (!row || !row.pending) {
    throw new AppError('invalid_session', 401, 'Invalid session');
  }
  const expiresAtMs = Date.parse(row.expiresAt);
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    db.delete(sessions).where(eq(sessions.id, row.id)).run();
    throw new AppError('invalid_session', 401, 'Invalid session');
  }
  const deleted = db
    .delete(sessions)
    .where(and(eq(sessions.id, row.id), eq(sessions.pending, true)))
    .run();
  if (deleted.changes !== 1) {
    throw new AppError('invalid_session', 401, 'Invalid session');
  }
  return createSession(row.userId, { pending: false });
}
