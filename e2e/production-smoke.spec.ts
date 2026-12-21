import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { githubRepoFromUrl } from '../src/services/github';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const repoRoot = process.cwd();
const UMAMI_URL = 'https://umami.example.invalid/script.js';

test.skip(
  !existsSync(path.join(repoRoot, '.next', 'BUILD_ID')),
  'requires npm run build first',
);

let server: ChildProcess | undefined;
let tempDir: string | undefined;
let dbPath = '';
let baseUrl = '';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const address = probe.address();
      if (address && typeof address === 'object') {
        probe.close(() => resolve(address.port));
      } else {
        probe.close(() => reject(new Error('could not bind a free port')));
      }
    });
  });
}

async function waitForHealth(url: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // server not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`health check timed out for ${url}`);
}

interface SeedProject {
  url: string | null;
  repoUrl: string | null;
  visibility: 'public' | 'private';
}

function seedContent(): {
  profile: { handle: string };
  projects: SeedProject[];
} {
  return JSON.parse(
    readFileSync(path.join(repoRoot, 'src', 'seed', 'content.json'), 'utf8'),
  ) as { profile: { handle: string }; projects: SeedProject[] };
}

function seedGithubCache(file: string): void {
  const sqlite = new Database(file);
  try {
    sqlite.pragma('busy_timeout = 5000');
    const now = new Date().toISOString();
    const insert = sqlite.prepare(
      'INSERT INTO github_cache (cache_key, payload, fetched_at) VALUES (?, ?, ?)',
    );

    const { profile, projects } = seedContent();
    const handle = profile.handle.toLowerCase();
    const publicRepos = [
      ...new Set(
        projects
          .filter((project) => project.visibility === 'public')
          .map(
            (project) =>
              githubRepoFromUrl(project.url) ??
              githubRepoFromUrl(project.repoUrl),
          )
          .filter((repo): repo is string => repo !== null),
      ),
    ];

    const activity = {
      login: handle,
      url: `https://github.com/${handle}`,
      followers: 42,
      publicRepos: publicRepos.length,
      totalContributions: 128,
      commits: 80,
      pullRequests: 12,
      issues: 5,
      reviews: 3,
      currentStreak: 4,
      weeks: [
        {
          days: [
            { date: '2026-12-01', count: 2, level: 1 },
            { date: '2026-12-02', count: 5, level: 2 },
            { date: '2026-12-03', count: 0, level: 0 },
            { date: '2026-12-04', count: 8, level: 3 },
            { date: '2026-12-05', count: 1, level: 1 },
            { date: '2026-12-06', count: 0, level: 0 },
            { date: '2026-12-07', count: 3, level: 1 },
          ],
        },
      ],
      languages: [
        { name: 'TypeScript', color: '#3178c6', percent: 60 },
        { name: 'Go', color: '#00add8', percent: 40 },
      ],
      repos: publicRepos.slice(0, 1).map((fullName) => ({
        name: fullName.split('/')[1],
        url: `https://github.com/${fullName}`,
        description: null,
        stars: 3,
        language: 'TypeScript',
        languageColor: '#3178c6',
        updatedAt: '2026-12-01T00:00:00.000Z',
      })),
    };
    insert.run(`activity:${handle}`, JSON.stringify(activity), now);

    publicRepos.forEach((repo, index) => {
      insert.run(`stars:${repo}`, JSON.stringify({ stars: 10 + index }), now);
    });
  } finally {
    sqlite.close();
  }
}

function renameTable(from: string, to: string): void {
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma('busy_timeout = 5000');
    sqlite.prepare(`ALTER TABLE ${from} RENAME TO ${to}`).run();
  } finally {
    sqlite.close();
  }
}

async function expectAccessible(page: Page, selector: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .include(selector)
    .analyze();
  expect(
    results.violations,
    `axe WCAG A/AA violations for "${selector}":\n${JSON.stringify(results.violations, null, 2)}`,
  ).toEqual([]);
}

async function expectNoUmami(page: Page): Promise<void> {
  await expect(page.locator(`script[src="${UMAMI_URL}"]`)).toHaveCount(0);
  await expect(
    page.locator(`link[rel="preload"][href="${UMAMI_URL}"]`),
  ).toHaveCount(0);
}

test.beforeAll(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'mainsite-smoke-'));
  dbPath = path.join(tempDir, 'site.db');
  const port = await freePort();
  baseUrl = `http://localhost:${port}`;
  const env = {
    ...process.env,
    DATABASE_PATH: dbPath,
    SESSION_SECRET: 'smoke-session-secret-0123456789abcdef',
    APP_URL: baseUrl,
    TRUSTED_PROXY_HOPS: '1',
    ADMIN_MFA_REQUIRED: 'true',
    SEASONAL_EFFECTS_DEFAULT: 'true',
    GITHUB_TOKEN: 'smoke-token',
    UMAMI_SCRIPT_URL: UMAMI_URL,
    UMAMI_WEBSITE_ID: '00000000-0000-0000-0000-000000000001',
    ADMIN_BOOTSTRAP_USERNAME: '',
    ADMIN_BOOTSTRAP_PASSWORD: '',
    UMAMI_API_URL: '',
    UMAMI_API_KEY: '',
  };

  for (const script of ['scripts/migrate.mjs', 'scripts/seed.mjs']) {
    execFileSync(process.execPath, [path.join(repoRoot, script)], {
      cwd: repoRoot,
      env,
      stdio: 'ignore',
    });
  }
  seedGithubCache(dbPath);

  server = spawn(
    process.execPath,
    [
      path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next'),
      'start',
      '-H',
      'localhost',
      '-p',
      String(port),
    ],
    { cwd: repoRoot, env, stdio: 'ignore' },
  );
  await waitForHealth(`${baseUrl}/api/v1/health`);
});

test.afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      if (server!.killed || server!.exitCode !== null) return resolve();
      const force = setTimeout(() => server!.kill('SIGKILL'), 2000);
      server!.once('exit', () => {
        clearTimeout(force);
        resolve();
      });
      server!.kill('SIGTERM');
    });
  }
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

test('segment error boundary recovers', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  try {
    renameTable('projects', 'projects_smoke_backup');
    await page.goto(`${baseUrl}/`);
    const screen = page.getByTestId('status-screen');
    await expect(screen).toBeVisible();
    await expect(screen).toHaveAttribute('data-status', 'error');
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText(
      'Something went wrong',
    );
    await expect(page.getByTestId('status-retry')).toBeVisible();
    await expect(page.getByTestId('status-retry')).toHaveText('Try again');
    await expect(page.locator('body')).not.toContainText('no such table');
    await expectNoUmami(page);
  } finally {
    renameTable('projects_smoke_backup', 'projects');
  }

  await page.getByTestId('status-retry').click();
  await expect(page.locator('#projects')).toBeVisible();
  await expect(page.getByTestId('status-screen')).toHaveCount(0);

  try {
    renameTable('projects', 'projects_smoke_backup');
    await page.goto(`${baseUrl}/da`);
    const screen = page.getByTestId('status-screen');
    await expect(screen).toBeVisible();
    await expect(screen.getByRole('heading', { level: 1 })).toHaveText(
      'Noget gik galt',
    );
    await expect(page.getByTestId('status-retry')).toHaveText('Prøv igen');
    await expectNoUmami(page);
  } finally {
    renameTable('projects_smoke_backup', 'projects');
  }

  await page.getByTestId('status-retry').click();
  await expect(page.locator('#projects')).toBeVisible();
  await expect(page.locator('#projects h2')).toHaveText('Projekter');
  await expect(page.getByTestId('status-screen')).toHaveCount(0);
});

test('global error fallback is bilingual and recovers', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  try {
    renameTable('profile', 'profile_smoke_backup');
    await page.goto(`${baseUrl}/`);
    const globalError = page.getByTestId('global-error');
    await expect(globalError).toBeVisible();
    const heading = globalError.getByRole('heading', { level: 1 });
    await expect(heading).toContainText('Something went wrong');
    await expect(heading).toContainText('Noget gik galt');
    await expect(page.getByTestId('global-error-home')).toHaveAttribute(
      'href',
      '/',
    );
    await expect(page.getByTestId('global-error-language')).toHaveAttribute(
      'href',
      '/da',
    );
    await expect(page.getByTestId('global-error-retry')).toContainText(
      'Try again',
    );
    await expect(page.getByTestId('global-error-retry')).toContainText(
      'Prøv igen',
    );
    await expect(page.locator('body')).not.toContainText('no such table');
    await expectNoUmami(page);
  } finally {
    renameTable('profile_smoke_backup', 'profile');
  }

  await page.getByTestId('global-error-retry').click();
  await expect(page.locator('#projects')).toBeVisible();
  await expect(page.getByTestId('global-error')).toHaveCount(0);
});

test('GitHub section renders from seeded cache and Umami is excluded from status screens', async ({
  page,
}) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );
  const umamiScript = page.locator(`script[src="${UMAMI_URL}"]`);

  await page.goto(`${baseUrl}/`);
  await expect(page.locator('header nav a[href="#github"]')).toBeVisible();
  await expect(page.locator('#github')).toBeVisible();
  await expect(page.locator('#github h2')).toBeVisible();
  await expect(page.locator('#github .or-gh-calendar')).toBeVisible();
  await expect(page.locator('#github .or-gh-day').first()).toBeVisible();
  await expect(umamiScript).toHaveCount(1);

  const notFoundEn = await page.goto(`${baseUrl}/does-not-exist`);
  expect(notFoundEn?.status()).toBe(404);
  await expectNoUmami(page);

  const notFoundDa = await page.goto(`${baseUrl}/da/does-not-exist`);
  expect(notFoundDa?.status()).toBe(404);
  await expectNoUmami(page);

  await page.goto(`${baseUrl}/da`);
  await expect(umamiScript).toHaveCount(1);

  try {
    renameTable('projects', 'projects_smoke_backup');
    await page.goto(`${baseUrl}/`);
    await expect(page.getByTestId('status-screen')).toBeVisible();
    await expectNoUmami(page);
  } finally {
    renameTable('projects_smoke_backup', 'projects');
  }

  try {
    renameTable('profile', 'profile_smoke_backup');
    await page.goto(`${baseUrl}/`);
    await expect(page.getByTestId('global-error')).toBeVisible();
    await expectNoUmami(page);
  } finally {
    renameTable('profile_smoke_backup', 'profile');
  }
});

test('404 status screens are accessible (EN and DA)', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  for (const path of ['/does-not-exist', '/da/does-not-exist']) {
    const response = await page.goto(`${baseUrl}${path}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByTestId('status-screen')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expectNoUmami(page);
    await expectAccessible(page, '[data-testid="status-screen"]');
  }
});

test('segment error screen is accessible', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  try {
    renameTable('projects', 'projects_smoke_backup');
    await page.goto(`${baseUrl}/`);
    await expect(page.getByTestId('status-screen')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expectNoUmami(page);
    await expectAccessible(page, '[data-testid="status-screen"]');
  } finally {
    renameTable('projects_smoke_backup', 'projects');
  }
});

test('global error fallback is accessible', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  try {
    renameTable('profile', 'profile_smoke_backup');
    await page.goto(`${baseUrl}/`);
    await expect(page.getByTestId('global-error')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('main')).toHaveCount(1);
    await expectNoUmami(page);
    await expectAccessible(page, '[data-testid="global-error"]');
  } finally {
    renameTable('profile_smoke_backup', 'profile');
  }
});

test('GitHub calendar section is accessible', async ({ page }) => {
  await page.route('https://umami.example.invalid/**', (route) =>
    route.abort(),
  );

  await page.goto(`${baseUrl}/`);
  await expect(page.locator('#github')).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('main')).toHaveCount(1);
  await expectAccessible(page, '#github');
});
