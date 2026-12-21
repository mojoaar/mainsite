import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const root = path.resolve(process.env.VERSION_ROOT || defaultRoot);

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version;
if (typeof version !== 'string' || version.trim() === '') {
  console.error('check-version: package.json has no version.');
  process.exit(1);
}

const lock = JSON.parse(
  readFileSync(path.join(root, 'package-lock.json'), 'utf8'),
);
const lockVersion = lock?.packages?.['']?.version;
if (typeof lockVersion !== 'string' || lockVersion.trim() === '') {
  console.error(
    'check-version: package-lock.json has no root version (packages[""].version).',
  );
  process.exit(1);
}
if (lockVersion !== version) {
  console.error(
    `check-version: package-lock.json version ${lockVersion} does not match package.json version ${version}.`,
  );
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
  `check-version: v${version} matches package.json, package-lock.json, and CHANGELOG.md.`,
);
