import { Algorithm, hash } from '@node-rs/argon2';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { passwordPolicyError } from '../src/auth/password-policy.ts';

const password = process.env.NEW_ADMIN_PASSWORD;
if (!password || password.trim().length === 0) {
  console.error('Usage: NEW_ADMIN_PASSWORD=<new password> npm run admin:reset');
  console.error('NEW_ADMIN_PASSWORD is required.');
  process.exit(1);
}
const policyError = passwordPolicyError(password);
if (policyError) {
  console.error(`admin-reset: ${policyError}`);
  process.exit(1);
}

const dbPath = process.env.DATABASE_PATH ?? './data/site.db';
if (dbPath !== ':memory:') {
  mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
}

const sqlite = new Database(dbPath);
try {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const admins = sqlite.prepare('SELECT id FROM admin_users ORDER BY id').all();
  if (admins.length === 0) {
    console.error('admin-reset: no admin user found.');
    process.exitCode = 1;
  } else if (admins.length > 1) {
    console.error('admin-reset: expected exactly one admin user.');
    process.exitCode = 1;
  } else {
    const passwordHash = await hash(password, {
      algorithm: Algorithm.Argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      outputLen: 32,
    });
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE admin_users
           SET password_hash = ?, totp_enabled = 0, totp_secret = NULL,
               pending_totp_secret = NULL, last_totp_step = NULL,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(passwordHash, now, admins[0].id);
      sqlite.prepare('DELETE FROM recovery_codes').run();
      sqlite.prepare('DELETE FROM sessions').run();
    })();
    console.log(
      'admin-reset: password updated; TOTP, recovery codes, and sessions cleared.',
    );
  }
} finally {
  sqlite.close();
}
