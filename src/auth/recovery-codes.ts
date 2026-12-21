import { createHash, createHmac, randomInt } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../db/client';
import { recoveryCodes } from '../db/schema';
import { getEnv } from '../lib/env';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 12;
const CODE_COUNT = 8;

function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashRecoveryCode(normalized: string): string {
  const { SESSION_SECRET } = getEnv();
  const digest = createHmac('sha256', SESSION_SECRET)
    .update(normalized)
    .digest('hex');
  return `hmac-v1:${digest}`;
}

function legacyHashRecoveryCode(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex');
}

function generatePlainCode(): string {
  let raw = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

export async function generateRecoveryCodes(): Promise<{
  plain: string[];
  hashes: string[];
}> {
  const plain = Array.from({ length: CODE_COUNT }, () => generatePlainCode());
  const hashes = plain.map((code) =>
    hashRecoveryCode(normalizeRecoveryCode(code)),
  );
  return { plain, hashes };
}

export async function verifyAndConsumeRecoveryCode(
  userId: number,
  code: string,
): Promise<boolean> {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) return false;
  const db = getDb();
  const match = db
    .select({ id: recoveryCodes.id })
    .from(recoveryCodes)
    .where(
      and(
        eq(recoveryCodes.userId, userId),
        inArray(recoveryCodes.codeHash, [
          hashRecoveryCode(normalized),
          legacyHashRecoveryCode(normalized),
        ]),
        isNull(recoveryCodes.usedAt),
      ),
    )
    .get();
  if (!match) return false;
  const result = db
    .update(recoveryCodes)
    .set({ usedAt: new Date().toISOString() })
    .where(and(eq(recoveryCodes.id, match.id), isNull(recoveryCodes.usedAt)))
    .run();
  return result.changes > 0;
}
