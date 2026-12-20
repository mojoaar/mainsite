import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
if (typeof version !== 'string' || version.trim() === '') {
  console.error('check-version: package.json has no version.');
  process.exit(1);
}

const expectedTag = process.argv[2] ?? process.env.GITHUB_REF_NAME;
if (expectedTag !== undefined && expectedTag !== '') {
  const tag = expectedTag.trim();
  if (tag !== `v${version}`) {
    console.error(
      `check-version: tag "${tag}" does not match package.json version v${version}.`,
    );
    process.exit(1);
  }
}

const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
if (!changelog.includes(`## [${version}]`)) {
  console.error(
    `check-version: CHANGELOG.md has no "## [${version}]" section.`,
  );
  process.exit(1);
}

console.log(
  `check-version: v${version} matches package.json and CHANGELOG.md.`,
);
