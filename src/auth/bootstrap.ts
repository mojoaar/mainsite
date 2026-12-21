import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { adminUsers } from '../db/schema';
import { hashPassword } from './password';
import { passwordPolicyError, USERNAME_MAX_LENGTH } from './password-policy';

export type AdminUser = typeof adminUsers.$inferSelect;

export function getAdminByUsername(username: string): AdminUser | null {
  return (
    getDb()
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.username, username))
      .get() ?? null
  );
}

export async function ensureBootstrapAdmin(): Promise<void> {
  const db = getDb();
  const existing = db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .limit(1)
    .get();
  if (existing) return;

  const username = process.env.ADMIN_BOOTSTRAP_USERNAME?.trim();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!username || !password) return;
  if (username.length > USERNAME_MAX_LENGTH) {
    throw new Error(
      `Invalid ADMIN_BOOTSTRAP_USERNAME configuration: username must be at most ${USERNAME_MAX_LENGTH} characters`,
    );
  }
  const policyError = passwordPolicyError(password);
  if (policyError) {
    throw new Error(
      `Invalid ADMIN_BOOTSTRAP_PASSWORD configuration: ${policyError}`,
    );
  }

  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();
  db.insert(adminUsers)
    .values({
      username,
      passwordHash,
      totpSecret: null,
      totpEnabled: false,
      lastTotpStep: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();
}
