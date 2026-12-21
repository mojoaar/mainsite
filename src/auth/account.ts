import { and, eq } from 'drizzle-orm';
import QRCode from 'qrcode';
import { getDb } from '../db/client';
import { adminUsers, profile, recoveryCodes } from '../db/schema';
import { AppError } from '../lib/errors';
import type { AdminUser } from './bootstrap';
import { hashPassword, verifyPassword } from './password';
import { passwordPolicyError } from './password-policy';
import { generateRecoveryCodes } from './recovery-codes';
import { revokeAllSessions } from './sessions';
import { generateTotpSecret, totpUri, verifyTotpCode } from './totp';

function getAdminById(userId: number): AdminUser | null {
  return (
    getDb().select().from(adminUsers).where(eq(adminUsers.id, userId)).get() ??
    null
  );
}

function getTotpIssuer(): string {
  const row = getDb()
    .select({ siteName: profile.siteName })
    .from(profile)
    .where(eq(profile.id, 1))
    .get();
  const siteName = row?.siteName?.trim();
  return siteName || 'Mainsite';
}

function writeRecoveryCodes(userId: number, hashes: string[]): void {
  const db = getDb();
  db.transaction((tx) => {
    tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).run();
    for (const codeHash of hashes) {
      tx.insert(recoveryCodes).values({ userId, codeHash, usedAt: null }).run();
    }
  });
}

export async function changePassword(
  userId: number,
  currentPassword: string,
  nextPassword: string,
): Promise<void> {
  const user = getAdminById(userId);
  if (!user) {
    throw new AppError('invalid_credentials', 401, 'Invalid credentials');
  }
  const valid = await verifyPassword(user.passwordHash, currentPassword);
  if (!valid) {
    throw new AppError('invalid_credentials', 401, 'Invalid credentials');
  }
  const policyError = passwordPolicyError(nextPassword);
  if (policyError) {
    throw new AppError('validation_error', 422, policyError);
  }
  const passwordHash = await hashPassword(nextPassword);
  getDb()
    .update(adminUsers)
    .set({ passwordHash, updatedAt: new Date().toISOString() })
    .where(eq(adminUsers.id, userId))
    .run();
  revokeAllSessions(userId);
}

export async function enrollTotp(userId: number): Promise<{
  secret: string;
  uri: string;
  qrDataUrl: string;
}> {
  const user = getAdminById(userId);
  if (!user) {
    throw new AppError('not_found', 404, 'Admin not found');
  }
  const secret = generateTotpSecret();
  const db = getDb();
  const now = new Date().toISOString();
  if (user.totpEnabled) {
    // Keep the active secret enabled until the replacement code is confirmed.
    db.update(adminUsers)
      .set({ pendingTotpSecret: secret, updatedAt: now })
      .where(eq(adminUsers.id, userId))
      .run();
  } else {
    db.update(adminUsers)
      .set({
        totpSecret: secret,
        pendingTotpSecret: null,
        totpEnabled: false,
        lastTotpStep: null,
        updatedAt: now,
      })
      .where(eq(adminUsers.id, userId))
      .run();
  }
  const uri = await totpUri(user.username, secret, getTotpIssuer());
  const qrDataUrl = await QRCode.toDataURL(uri);
  return { secret, uri, qrDataUrl };
}

export async function confirmTotpEnrollment(
  userId: number,
  code: string,
): Promise<string[]> {
  const user = getAdminById(userId);
  if (!user) {
    throw new AppError('invalid_code', 422, 'Invalid code');
  }
  if (user.pendingTotpSecret) {
    return confirmTotpReenrollment(userId, code);
  }
  // Initial enrollment is only valid while MFA is still disabled; a stale or
  // duplicate confirmation must never replace already-issued recovery codes.
  if (user.totpEnabled || !user.totpSecret) {
    throw new AppError('invalid_code', 422, 'Invalid code');
  }
  const result = await verifyTotpCode(user.totpSecret, code, null);
  if (!result.ok) {
    throw new AppError('invalid_code', 422, 'Invalid code');
  }
  const { plain, hashes } = await generateRecoveryCodes();
  const db = getDb();
  db.transaction((tx) => {
    const updated = tx
      .update(adminUsers)
      .set({
        totpEnabled: true,
        pendingTotpSecret: null,
        lastTotpStep: result.step,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(adminUsers.id, userId), eq(adminUsers.totpEnabled, false)))
      .run();
    if (updated.changes !== 1) {
      throw new AppError('invalid_code', 422, 'Invalid code');
    }
    tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).run();
    for (const codeHash of hashes) {
      tx.insert(recoveryCodes).values({ userId, codeHash, usedAt: null }).run();
    }
  });
  return plain;
}

export async function confirmTotpReenrollment(
  userId: number,
  code: string,
): Promise<string[]> {
  const user = getAdminById(userId);
  if (!user?.pendingTotpSecret) {
    throw new AppError('invalid_code', 422, 'Invalid code');
  }
  const pendingSecret = user.pendingTotpSecret;
  const result = await verifyTotpCode(pendingSecret, code, null);
  if (!result.ok) {
    throw new AppError('invalid_code', 422, 'Invalid code');
  }
  const { plain, hashes } = await generateRecoveryCodes();
  const db = getDb();
  db.transaction((tx) => {
    const updated = tx
      .update(adminUsers)
      .set({
        totpSecret: pendingSecret,
        pendingTotpSecret: null,
        totpEnabled: true,
        lastTotpStep: result.step,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(adminUsers.id, userId),
          eq(adminUsers.pendingTotpSecret, pendingSecret),
        ),
      )
      .run();
    if (updated.changes !== 1) {
      throw new AppError('invalid_code', 422, 'Invalid code');
    }
    tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).run();
    for (const codeHash of hashes) {
      tx.insert(recoveryCodes).values({ userId, codeHash, usedAt: null }).run();
    }
  });
  return plain;
}

export async function regenerateRecoveryCodes(
  userId: number,
): Promise<string[]> {
  const { plain, hashes } = await generateRecoveryCodes();
  writeRecoveryCodes(userId, hashes);
  return plain;
}
