import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = path.resolve(process.cwd(), 'scripts/check-version.mjs');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop() as string, { recursive: true, force: true });
  }
});

function makeFixture(options: {
  version?: string;
  lockVersion?: string;
  changelog?: string;
}): string {
  const version = options.version ?? '1.2.3';
  const lockVersion = options.lockVersion ?? version;
  const dir = mkdtempSync(path.join(tmpdir(), 'mainsite-check-version-'));
  tempDirs.push(dir);
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'mainsite', version }),
  );
  writeFileSync(
    path.join(dir, 'package-lock.json'),
    JSON.stringify({
      name: 'mainsite',
      version: lockVersion,
      lockfileVersion: 3,
      packages: { '': { name: 'mainsite', version: lockVersion } },
    }),
  );
  writeFileSync(
    path.join(dir, 'CHANGELOG.md'),
    options.changelog ??
      `# Changelog\n\n## [${version}] - 2026-01-01\n\n### Added\n\n- Thing.\n`,
  );
  return dir;
}

function runCheck(
  root: string,
  args: string[] = [],
  env: Record<string, string> = {},
) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      VERSION_ROOT: root,
      GITHUB_REF_NAME: '',
      ...env,
    },
    encoding: 'utf8',
  });
}

describe('check-version script', () => {
  it('passes when package, lockfile, tag, and changelog versions match', () => {
    const root = makeFixture({});
    const result = runCheck(root, ['v1.2.3']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('v1.2.3 matches package.json');
    expect(result.stdout).toContain('package-lock.json');
    expect(result.stdout).toContain('CHANGELOG.md');
  });

  it('passes with VERSION_ROOT fixtures when the tag comes from GITHUB_REF_NAME', () => {
    const root = makeFixture({});
    const result = runCheck(root, [], { GITHUB_REF_NAME: 'v1.2.3' });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('v1.2.3 matches package.json');
  });

  it('fails clearly when the root package-lock version mismatches', () => {
    const root = makeFixture({ lockVersion: '1.2.4' });
    const result = runCheck(root, ['v1.2.3']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('package-lock.json');
    expect(result.stderr).toContain('1.2.4');
    expect(result.stderr).toContain('1.2.3');
  });

  it('fails clearly when the changelog heading is missing', () => {
    const root = makeFixture({
      changelog: '# Changelog\n\n## [1.2.2] - 2026-01-01\n',
    });
    const result = runCheck(root, ['v1.2.3']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('CHANGELOG.md');
    expect(result.stderr).toContain('## [1.2.3]');
  });

  it('fails clearly when the tag does not match the package version', () => {
    const root = makeFixture({});
    const result = runCheck(root, ['v9.9.9']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('tag "v9.9.9"');
    expect(result.stderr).toContain('v1.2.3');
  });
});
