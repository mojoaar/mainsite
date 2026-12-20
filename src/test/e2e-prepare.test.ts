import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = resolve(process.cwd(), 'scripts', 'e2e-prepare.mjs');

function runWith(dbPath: string): number {
  try {
    execFileSync(process.execPath, [script], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_PATH: dbPath },
      stdio: 'pipe',
    });
    return 0;
  } catch (error) {
    const status = (error as { status?: number }).status;
    return typeof status === 'number' ? status : 1;
  }
}

describe('scripts/e2e-prepare.mjs', () => {
  it('refuses an unrelated DATABASE_PATH and leaves its files untouched', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mainsite-e2e-prepare-'));
    try {
      const dbPath = join(dir, 'dev.db');
      const backups = join(dir, 'backups');
      mkdirSync(backups, { recursive: true });
      writeFileSync(dbPath, 'sentinel-content');
      const backup = join(backups, 'backup.db');
      writeFileSync(backup, 'keep-me');

      expect(runWith(dbPath)).not.toBe(0);

      expect(existsSync(dbPath)).toBe(true);
      expect(readFileSync(dbPath, 'utf8')).toBe('sentinel-content');
      expect(existsSync(backup)).toBe(true);
      expect(readFileSync(backup, 'utf8')).toBe('keep-me');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('prepares the harness-owned database when DATABASE_PATH matches', () => {
    const dbPath = join(process.cwd(), 'e2e', '.data', 'site.db');
    expect(runWith(dbPath)).toBe(0);
    expect(existsSync(dbPath)).toBe(true);
  });
});
