import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { generateSecret, generateURI, verify as verifyOtp } from 'otplib';
import { getDb } from '../db/client';
import { adminUsers } from '../db/schema';
import type { AdminUser } from './bootstrap';

const PERIOD_SECONDS = 30;
const EPOCH_TOLERANCE_SECONDS = PERIOD_SECONDS;

export function generateTotpSecret(): string {
  return generateSecret();
}

export async function totpUri(
  username: string,
  secret: string,
  issuer: string,
): Promise<string> {
  return generateURI({
    issuer,
    label: username,
    secret,
    period: PERIOD_SECONDS,
  });
}

export async function verifyTotpCode(
  secret: string,
  code: string,
  afterStep?: number | null,
): Promise<{ ok: true; step: number } | { ok: false }> {
  try {
    const result = await verifyOtp({
      secret,
      token: code.trim(),
      period: PERIOD_SECONDS,
      epochTolerance: EPOCH_TOLERANCE_SECONDS,
      afterTimeStep: afterStep ?? undefined,
    });
    if (!result.valid) return { ok: false };
    if (!('timeStep' in result) || typeof result.timeStep !== 'number') {
      return { ok: false };
    }
    return { ok: true, step: result.timeStep };
  } catch {
    return { ok: false };
  }
}

export async function verifyTotpForLogin(
  user: AdminUser,
  code: string,
): Promise<{ ok: boolean }> {
  if (!user.totpSecret) return { ok: false };
  const result = await verifyTotpCode(user.totpSecret, code, user.lastTotpStep);
  if (!result.ok) return { ok: false };

  const update = getDb()
    .update(adminUsers)
    .set({
      lastTotpStep: result.step,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(adminUsers.id, user.id),
        or(
          isNull(adminUsers.lastTotpStep),
          lt(adminUsers.lastTotpStep, result.step),
        ),
      ),
    )
    .run();
  return { ok: update.changes > 0 };
}
