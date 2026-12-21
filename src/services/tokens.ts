import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { getDb } from '../db/client';
import { apiTokens } from '../db/schema';
import { AppError } from '../lib/errors';
import { parseOrThrow, tokenInputSchema } from './schemas';
import type { Actor, TokenScope } from './types';

export interface TokenSummary {
  id: number;
  name: string;
  prefix: string;
  scope: TokenScope;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdBy: string;
  createdAt: string;
}

export interface TokenPrincipal {
  tokenId: number;
  scope: TokenScope;
  name: string;
}

export const TOKEN_PREFIX = 'mst_';
export const TOKEN_LAST_USED_INTERVAL_MS = 5 * 60_000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function toSummary(row: typeof apiTokens.$inferSelect): TokenSummary {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scope: row.scope,
    lastUsedAt: row.lastUsedAt,
    revokedAt: row.revokedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export async function createApiToken(
  input: { name: string; scope: TokenScope },
  actor: Actor,
): Promise<{ token: string; record: TokenSummary }> {
  const validated = parseOrThrow(tokenInputSchema, input);
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  const createdAt = new Date().toISOString();
  const inserted = getDb()
    .insert(apiTokens)
    .values({
      name: validated.name,
      tokenHash: hashToken(token),
      prefix: token.slice(0, 12),
      scope: validated.scope,
      lastUsedAt: null,
      revokedAt: null,
      createdBy: actor.id,
      createdAt,
    })
    .returning()
    .get();
  if (!inserted) {
    throw new AppError('token_create_failed', 500, 'Failed to create token');
  }
  return { token, record: toSummary(inserted) };
}

export function listApiTokens(): TokenSummary[] {
  return getDb()
    .select()
    .from(apiTokens)
    .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id))
    .all()
    .map(toSummary);
}

export function revokeApiToken(id: number): void {
  getDb()
    .update(apiTokens)
    .set({ revokedAt: new Date().toISOString() })
    .where(and(eq(apiTokens.id, id), isNull(apiTokens.revokedAt)))
    .run();
}

export function authenticateBearer(
  header: string | null,
): TokenPrincipal | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1];
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const db = getDb();
  const row = db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.tokenHash, hashToken(token)))
    .get();
  if (!row || row.revokedAt) return null;
  const now = Date.now();
  const lastUsedMs = row.lastUsedAt ? Date.parse(row.lastUsedAt) : NaN;
  if (
    !row.lastUsedAt ||
    !Number.isFinite(lastUsedMs) ||
    now - lastUsedMs >= TOKEN_LAST_USED_INTERVAL_MS
  ) {
    db.update(apiTokens)
      .set({ lastUsedAt: new Date(now).toISOString() })
      .where(eq(apiTokens.id, row.id))
      .run();
  }
  return { tokenId: row.id, scope: row.scope, name: row.name };
}
