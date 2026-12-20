import { createHash, randomInt } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '../db/client';
import { recoveryCodes } from '../db/schema';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;
const CODE_COUNT = 8;

function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashRecoveryCode(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex');
}

function generatePlainCode(): string {
  let raw = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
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
  const codeHash = hashRecoveryCode(normalized);
  const result = getDb()
    .update(recoveryCodes)
    .set({ usedAt: new Date().toISOString() })
    .where(
      and(
        eq(recoveryCodes.userId, userId),
        eq(recoveryCodes.codeHash, codeHash),
        isNull(recoveryCodes.usedAt),
      ),
    )
    .run();
  return result.changes > 0;
}
