import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const personalPattern = /johansen|morten|mojoaar/i;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry.startsWith('.')) return [];
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return [full];
  });
}

function directories(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    if (entry.startsWith('.')) return [];
    const full = path.join(dir, entry);
    return statSync(full).isDirectory() ? [full, ...directories(full)] : [];
  });
}

describe('branding', () => {
  it('contains no personal strings in source files or package.json', () => {
    const files = [
      ...walk(path.join(root, 'src')).filter((file) => {
        const rel = path.relative(root, file);
        if (rel.startsWith(path.join('src', 'seed') + path.sep)) return false;
        if (rel.startsWith(path.join('src', 'test') + path.sep)) return false;
        return !file.endsWith('.test.ts');
      }),
      path.join(root, 'package.json'),
    ];
    const offenders = files.filter((file) =>
      personalPattern.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('has no personal route directory names under src/app', () => {
    const appDir = path.join(root, 'src', 'app');
    const offenders = directories(appDir).filter((dir) =>
      personalPattern.test(path.basename(dir)),
    );
    expect(offenders).toEqual([]);
  });
});
