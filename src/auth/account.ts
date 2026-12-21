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

export const MAX_ADMIN_AVATAR_BYTES = 2 * 1024 * 1024;
export const MAX_DISPLAY_NAME_LENGTH = 100;
export type AdminAvatarMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface AdminAccount {
  username: string;
  displayName: string;
  avatarUpdatedAt: string | null;
}

function getAdminById(userId: number): AdminUser | null {
  return (
    getDb().select().from(adminUsers).where(eq(adminUsers.id, userId)).get() ??
    null
  );
}

export function getAdminAccount(userId: number): AdminAccount | null {
  const row = getDb()
    .select({
      username: adminUsers.username,
      displayName: adminUsers.displayName,
      avatarUpdatedAt: adminUsers.avatarUpdatedAt,
    })
    .from(adminUsers)
    .where(eq(adminUsers.id, userId))
    .get();
  if (!row) return null;
  return {
    username: row.username,
    displayName: row.displayName?.trim() || row.username,
    avatarUpdatedAt: row.avatarUpdatedAt ?? null,
  };
}

export function updateAdminDisplayName(
  userId: number,
  displayName: string,
): string {
  const user = getAdminAccount(userId);
  if (!user) {
    throw new AppError('not_found', 404, 'Admin not found');
  }
  const normalized = displayName.trim().replace(/\s+/g, ' ');
  if (normalized.length > MAX_DISPLAY_NAME_LENGTH) {
    throw new AppError(
      'validation_error',
      422,
      `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.`,
    );
  }
  getDb()
    .update(adminUsers)
    .set({
      displayName: normalized || null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(adminUsers.id, userId))
    .run();
  return normalized || user.username;
}

export function detectAvatarMime(data: Uint8Array): AdminAvatarMime | null {
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function setAdminAvatar(
  userId: number,
  data: Uint8Array,
): { mime: AdminAvatarMime; updatedAt: string } {
  if (!getAdminAccount(userId)) {
    throw new AppError('not_found', 404, 'Admin not found');
  }
  if (data.length === 0) {
    throw new AppError('validation_error', 422, 'Choose an image to upload.');
  }
  if (data.length > MAX_ADMIN_AVATAR_BYTES) {
    throw new AppError(
      'validation_error',
      422,
      'Avatar must be 2 MB or smaller.',
    );
  }
  const mime = detectAvatarMime(data);
  if (!mime) {
    throw new AppError(
      'validation_error',
      422,
      'Avatar must be a PNG, JPEG, or WebP image.',
    );
  }
  const now = new Date().toISOString();
  getDb()
    .update(adminUsers)
    .set({
      avatarData: Buffer.from(data),
      avatarMime: mime,
      avatarUpdatedAt: now,
      updatedAt: now,
    })
    .where(eq(adminUsers.id, userId))
    .run();
  return { mime, updatedAt: now };
}

export function clearAdminAvatar(userId: number): void {
  if (!getAdminAccount(userId)) {
    throw new AppError('not_found', 404, 'Admin not found');
  }
  getDb()
    .update(adminUsers)
    .set({
      avatarData: null,
      avatarMime: null,
      avatarUpdatedAt: null,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(adminUsers.id, userId))
    .run();
}

export function getAdminAvatar(
  userId: number,
): { data: Buffer; mime: AdminAvatarMime } | null {
  const row = getDb()
    .select({ data: adminUsers.avatarData, mime: adminUsers.avatarMime })
    .from(adminUsers)
    .where(eq(adminUsers.id, userId))
    .get();
  if (!row?.data || !row.mime) return null;
  const mime = detectAvatarMime(row.data);
  if (!mime) return null;
  return { data: row.data, mime };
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
