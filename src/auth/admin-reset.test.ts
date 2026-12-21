import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function makeDbPath(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-admin-reset-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'test.db');
  const sqlite = new Database(dbPath);
  try {
    migrate(drizzle(sqlite), {
      migrationsFolder: path.join(process.cwd(), 'drizzle'),
    });
  } finally {
    sqlite.close();
  }
  return dbPath;
}

function runReset(
  dbPath: string,
  env: Record<string, string | undefined> = {},
): ReturnType<typeof spawnSync> {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, DATABASE_PATH: dbPath };
  delete childEnv.NEW_ADMIN_PASSWORD;
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete childEnv[key];
    else childEnv[key] = value;
  }
  return spawnSync(process.execPath, ['scripts/admin-reset.mjs'], {
    cwd: process.cwd(),
    env: childEnv,
    encoding: 'utf8',
  });
}

async function seedAdminState(dbPath: string): Promise<void> {
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma('foreign_keys = ON');
    const now = new Date().toISOString();
    const info = sqlite
      .prepare(
        `INSERT INTO admin_users (
          username, password_hash, totp_secret, totp_enabled, last_totp_step,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        'admin',
        await hashPassword('oldpass'),
        'JBSWY3DPEHPK3PXP',
        1,
        123456,
        now,
        now,
      );
    sqlite
      .prepare(
        'INSERT INTO recovery_codes (user_id, code_hash, used_at) VALUES (?, ?, NULL)',
      )
      .run(info.lastInsertRowid, 'recovery-hash');
    sqlite
      .prepare(
        `INSERT INTO sessions (
          token_hash, user_id, pending, created_at, last_seen_at, expires_at
        ) VALUES (?, ?, 0, ?, ?, ?)`,
      )
      .run(
        'session-hash',
        info.lastInsertRowid,
        now,
        now,
        new Date(Date.now() + 86_400_000).toISOString(),
      );
  } finally {
    sqlite.close();
  }
}

describe('admin reset script', () => {
  it('resets password, disables TOTP, and clears recovery codes and sessions', async () => {
    const dbPath = makeDbPath();
    await seedAdminState(dbPath);

    const result = runReset(dbPath, { NEW_ADMIN_PASSWORD: 'new-password' });
    expect(result.status, String(result.stderr)).toBe(0);

    const sqlite = new Database(dbPath);
    try {
      const admin = sqlite
        .prepare(
          `SELECT password_hash, totp_secret, totp_enabled, last_totp_step
           FROM admin_users WHERE username = 'admin'`,
        )
        .get() as {
        password_hash: string;
        totp_secret: string | null;
        totp_enabled: number;
        last_totp_step: number | null;
      };
      expect(admin.password_hash).not.toBe('new-password');
      expect(await verifyPassword(admin.password_hash, 'oldpass')).toBe(false);
      expect(await verifyPassword(admin.password_hash, 'new-password')).toBe(
        true,
      );
      expect(admin.totp_secret).toBeNull();
      expect(admin.totp_enabled).toBe(0);
      expect(admin.last_totp_step).toBeNull();

      const recoveryCount = sqlite
        .prepare('SELECT COUNT(*) AS count FROM recovery_codes')
        .get() as { count: number };
      const sessionCount = sqlite
        .prepare('SELECT COUNT(*) AS count FROM sessions')
        .get() as { count: number };
      expect(recoveryCount.count).toBe(0);
      expect(sessionCount.count).toBe(0);
    } finally {
      sqlite.close();
    }
  });

  it('exits non-zero when NEW_ADMIN_PASSWORD is missing', () => {
    const dbPath = makeDbPath();
    const result = runReset(dbPath);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('NEW_ADMIN_PASSWORD');
  });

  it('rejects a short NEW_ADMIN_PASSWORD and leaves the password unchanged', async () => {
    const dbPath = makeDbPath();
    await seedAdminState(dbPath);
    const result = runReset(dbPath, { NEW_ADMIN_PASSWORD: 'short' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('at least 12');

    const sqlite = new Database(dbPath);
    try {
      const admin = sqlite
        .prepare(
          `SELECT password_hash, totp_enabled
           FROM admin_users WHERE username = 'admin'`,
        )
        .get() as { password_hash: string; totp_enabled: number };
      expect(await verifyPassword(admin.password_hash, 'oldpass')).toBe(true);
      expect(await verifyPassword(admin.password_hash, 'short')).toBe(false);
      expect(admin.totp_enabled).toBe(1);
    } finally {
      sqlite.close();
    }
  });

  it('exits non-zero when no admin user exists', () => {
    const dbPath = makeDbPath();
    const result = runReset(dbPath, { NEW_ADMIN_PASSWORD: 'new-password' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('admin');
  });

  it('resets an admin with a 256-character username without altering it', async () => {
    const dbPath = makeDbPath();
    const longUsername = 'a'.repeat(256);
    const now = new Date().toISOString();
    const sqlite = new Database(dbPath);
    try {
      sqlite.pragma('foreign_keys = ON');
      sqlite
        .prepare(
          `INSERT INTO admin_users (
            username, password_hash, totp_secret, totp_enabled, last_totp_step,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          longUsername,
          await hashPassword('oldpass'),
          null,
          0,
          null,
          now,
          now,
        );
    } finally {
      sqlite.close();
    }

    const result = runReset(dbPath, { NEW_ADMIN_PASSWORD: 'new-password' });
    expect(result.status, String(result.stderr)).toBe(0);

    const check = new Database(dbPath);
    try {
      const admin = check.prepare('SELECT username FROM admin_users').get() as {
        username: string;
      };
      expect(admin.username).toBe(longUsername);
    } finally {
      check.close();
    }
  });
});
