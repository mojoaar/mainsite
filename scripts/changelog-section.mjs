import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = (process.argv[2] ?? '').trim().replace(/^v/, '');

if (version === '') {
  console.error('changelog-section: pass a version, for example v1.0.1.');
  process.exit(1);
}

const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const lines = changelog.split(/\r?\n/);
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const heading = new RegExp(`^## \\[${escaped}\\]`);
const start = lines.findIndex((line) => heading.test(line));

if (start === -1) {
  console.error(
    `changelog-section: CHANGELOG.md has no "## [${version}]" section.`,
  );
  process.exit(1);
}

let end = lines.findIndex(
  (line, index) => index > start && /^## \[/.test(line),
);
if (end === -1) end = lines.length;

const notes = lines
  .slice(start + 1, end)
  .join('\n')
  .trim();

if (notes === '') {
  console.error(
    `changelog-section: CHANGELOG.md section for ${version} is empty.`,
  );
  process.exit(1);
}

console.log(notes);
