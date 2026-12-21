import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiTokens } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  TOKEN_LAST_USED_INTERVAL_MS,
  TOKEN_PREFIX,
  authenticateBearer,
  createApiToken,
  listApiTokens,
  revokeApiToken,
} from './tokens';
import type { Actor } from './types';

const actor: Actor = { type: 'session', id: '1' };

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

afterEach(() => {
  vi.useRealTimers();
  resetTestDb();
});

describe('API tokens service', () => {
  it('creates a plaintext token once and stores only its sha256 hash and 12-char prefix', async () => {
    await withTestDb(async (db) => {
      const { token, record } = await createApiToken(
        { name: 'Build script', scope: 'read' },
        actor,
      );

      expect(token).toMatch(/^mst_[A-Za-z0-9_-]{43}$/);
      expect(record.name).toBe('Build script');
      expect(record.scope).toBe('read');
      expect(record.prefix).toBe(token.slice(0, 12));
      expect(record.createdBy).toBe('1');
      expect(record.revokedAt).toBeNull();
      expect(record.lastUsedAt).toBeNull();
      expect('token' in record).toBe(false);
      expect('tokenHash' in record).toBe(false);
      expect(JSON.stringify(record)).not.toContain(token);

      const row = db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.id, record.id))
        .get();
      expect(row).toBeDefined();
      expect(row?.tokenHash).toBe(sha256(token));
      expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row?.prefix).toBe(token.slice(0, 12));
      expect(row?.name).toBe('Build script');
      expect(row?.scope).toBe('read');

      const listed = listApiTokens();
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({
        id: record.id,
        name: 'Build script',
        prefix: token.slice(0, 12),
        scope: 'read',
      });
      expect(JSON.stringify(listed)).not.toContain(token);
      expect(JSON.stringify(listed)).not.toContain(sha256(token));
    });
  });

  it('authenticates a bearer token, returns its principal, and updates last_used_at', async () => {
    await withTestDb(async (db) => {
      const { token, record } = await createApiToken(
        { name: 'Build script', scope: 'read' },
        actor,
      );

      const principal = authenticateBearer(`Bearer ${token}`);
      expect(principal).toEqual({
        tokenId: record.id,
        scope: 'read',
        name: 'Build script',
      });

      const row = db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.id, record.id))
        .get();
      expect(row?.lastUsedAt).toBeTruthy();
      expect(Number.isFinite(Date.parse(row?.lastUsedAt ?? ''))).toBe(true);
      expect(listApiTokens()[0].lastUsedAt).toBe(row?.lastUsedAt ?? null);
    });
  });

  it('throttles lastUsedAt writes to once per five minutes', async () => {
    await withTestDb(async (db) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      expect(TOKEN_PREFIX).toBe('mst_');
      expect(TOKEN_LAST_USED_INTERVAL_MS).toBe(5 * 60_000);
      const { token, record } = await createApiToken(
        { name: 'Build script', scope: 'read' },
        actor,
      );
      expect(token.startsWith(TOKEN_PREFIX)).toBe(true);
      const getRow = () =>
        db.select().from(apiTokens).where(eq(apiTokens.id, record.id)).get();

      expect(authenticateBearer(`Bearer ${token}`)?.tokenId).toBe(record.id);
      expect(getRow()?.lastUsedAt).toBe('2026-01-01T00:00:00.000Z');

      vi.setSystemTime(new Date('2026-01-01T00:04:59Z'));
      expect(authenticateBearer(`Bearer ${token}`)?.tokenId).toBe(record.id);
      expect(getRow()?.lastUsedAt).toBe('2026-01-01T00:00:00.000Z');

      vi.setSystemTime(new Date('2026-01-01T00:05:00Z'));
      expect(authenticateBearer(`Bearer ${token}`)?.tokenId).toBe(record.id);
      expect(getRow()?.lastUsedAt).toBe('2026-01-01T00:05:00.000Z');
    });
  });

  it('rejects tokens without the mst_ prefix before querying the database', async () => {
    await withTestDb(async (db) => {
      const legacy = 'legacy-token-without-prefix';
      db.insert(apiTokens)
        .values({
          name: 'Legacy',
          tokenHash: sha256(legacy),
          prefix: legacy.slice(0, 12),
          scope: 'read',
          lastUsedAt: null,
          revokedAt: null,
          createdBy: '1',
          createdAt: new Date().toISOString(),
        })
        .run();
      const selectSpy = vi.spyOn(db, 'select');
      try {
        expect(authenticateBearer(`Bearer ${legacy}`)).toBeNull();
        expect(selectSpy).not.toHaveBeenCalled();
      } finally {
        selectSpy.mockRestore();
      }
      expect(
        db
          .select()
          .from(apiTokens)
          .where(eq(apiTokens.tokenHash, sha256(legacy)))
          .get()?.lastUsedAt,
      ).toBeNull();
    });
  });

  it('accepts write scope tokens and rejects wrong, revoked, or malformed bearers', async () => {
    await withTestDb(async () => {
      const write = await createApiToken(
        { name: 'Write bot', scope: 'write' },
        actor,
      );
      expect(authenticateBearer(`Bearer ${write.token}`)).toMatchObject({
        tokenId: write.record.id,
        scope: 'write',
        name: 'Write bot',
      });

      expect(
        authenticateBearer(
          'Bearer mst_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        ),
      ).toBeNull();
      expect(authenticateBearer(null)).toBeNull();
      expect(authenticateBearer('')).toBeNull();
      expect(authenticateBearer(`Token ${write.token}`)).toBeNull();
      expect(authenticateBearer(`Bearer ${write.token} extra`)).toBeNull();
      expect(authenticateBearer('Bearer')).toBeNull();
      expect(authenticateBearer(write.token)).toBeNull();

      revokeApiToken(write.record.id);
      expect(authenticateBearer(`Bearer ${write.token}`)).toBeNull();
      const listed = listApiTokens();
      expect(
        listed.find((item) => item.id === write.record.id)?.revokedAt,
      ).toBeTruthy();
    });
  });

  it('rejects empty names and unknown scopes with AppError 422', async () => {
    await withTestDb(async (db) => {
      for (const input of [
        { name: '', scope: 'read' as const },
        { name: '   ', scope: 'read' as const },
        { name: 'x'.repeat(81), scope: 'read' as const },
        { name: 'Bad scope', scope: 'admin' as unknown as 'read' },
      ]) {
        const error = await createApiToken(input, actor).catch((err) => err);
        expect(error).toBeInstanceOf(AppError);
        expect(error).toMatchObject({
          code: 'validation_error',
          status: 422,
        });
      }
      expect(db.select().from(apiTokens).all()).toHaveLength(0);
    });
  });
});
