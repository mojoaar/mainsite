import { execFileSync } from 'node:child_process';

export function seedTestContent(): void {
  const dbPath = process.env.DATABASE_PATH;
  if (!dbPath) throw new Error('DATABASE_PATH is not set');
  execFileSync('node', ['scripts/seed.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_PATH: dbPath },
    encoding: 'utf8',
  });
}
