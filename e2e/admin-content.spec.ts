import { execFileSync } from 'node:child_process';
import path from 'node:path';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { freshTotpCode } from './helpers/totp';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const adminPassword = 'e2e-admin-pass';
const profileEnTagline = 'e2e EN tagline';
const profileDaTagline = 'e2e DA tagline';
const profileDaBio = 'e2e dansk bio';
const projectName = 'e2e project';
const projectSlug = 'e2e-project';
const projectEn = 'e2e project english description';
const projectDa = 'e2e project dansk beskrivelse';
const projectUrl = 'https://example.com/e2e-project';

let storageState: Awaited<ReturnType<BrowserContext['storageState']>>;
let recoveryCodes: string[] = [];
let openContexts: BrowserContext[] = [];

function resetAdmin() {
  const root = process.cwd();
  execFileSync(
    process.execPath,
    [path.resolve(root, 'scripts/admin-reset.mjs')],
    {
      cwd: root,
      env: {
        ...process.env,
        NEW_ADMIN_PASSWORD: adminPassword,
        DATABASE_PATH: path.resolve(root, 'e2e/.data/site.db'),
      },
      stdio: 'pipe',
    },
  );
}

test.beforeAll(async ({ browser }) => {
  resetAdmin();
  const baseURL = test.info().project.use.baseURL as string;
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/admin/login');
    await page.locator('#login-username').fill('admin');
    await page.locator('#login-password').fill(adminPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin\/enroll$/);
    const secret = (await page.getByTestId('enroll-secret').innerText()).trim();
    const { code } = await freshTotpCode(secret, { minRemainingMs: 10000 });
    await page.getByLabel('Verification code').fill(code);
    await page.getByRole('button', { name: 'Verify and enable' }).click();
    const codesList = page.getByTestId('recovery-codes');
    await expect(codesList).toBeVisible();
    const codes = await codesList.locator('code').allInnerTexts();
    recoveryCodes = codes.map((value) => value.trim());
    expect(recoveryCodes).toHaveLength(8);
    await page.getByTestId('enroll-continue').click();
    await expect(page).toHaveURL(/\/admin$/);
    storageState = await context.storageState();
  } finally {
    await context.close();
  }
});

test.afterAll(() => {
  resetAdmin();
});

test.afterEach(async () => {
  await Promise.all(openContexts.map((context) => context.close()));
  openContexts = [];
});

async function openAdminPage(
  browser: Browser,
  options: { viewport?: { width: number; height: number } } = {},
): Promise<Page> {
  const baseURL = test.info().project.use.baseURL as string;
  const context = await browser.newContext({
    baseURL,
    storageState,
    viewport: options.viewport,
  });
  openContexts.push(context);
  return context.newPage();
}

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
}

async function publicProjectNames(page: Page): Promise<string[]> {
  const names = await page.locator('#projects article h3').allInnerTexts();
  return names.map((name) => name.trim());
}

test('profile: edit EN/DA tagline and DA bio, reflected on public pages and /me', async ({
  browser,
  request,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/profile');
  await expect(
    page.getByRole('heading', { name: 'Profile', level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Tagline (EN)').fill(profileEnTagline);
  await page.getByRole('tab', { name: 'Dansk' }).click();
  await page.getByLabel('Tagline (DA)').fill(profileDaTagline);
  await page.getByLabel('Bio (DA)').fill(profileDaBio);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved.');

  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(profileEnTagline);
  await page.goto('/da');
  await expect(page.locator('.or-terminal__text')).toHaveText(profileDaTagline);
  const me = await request.get('/me?lang=da');
  expect(me.status()).toBe(200);
  const body = await me.json();
  expect(body.bio).toBe(profileDaBio);
});

test('profile: empty EN tagline shows validation error and keeps public content', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/profile');
  await page.getByLabel('Tagline (EN)').fill('');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.locator('.admin-error')).toContainText(
    'This field is required.',
  );
  await expect(page.locator('.admin-field-error').first()).toBeVisible();
  await expect(page.getByText('Profile saved.')).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(profileEnTagline);
});

test('site settings: toggling skills hides and restores the public section', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/site');
  await expect(
    page.getByRole('heading', { name: 'Site settings', level: 1 }),
  ).toBeVisible();
  const skills = page.getByLabel('Skills');
  await expect(skills).toBeChecked();
  await skills.uncheck();
  await page.getByRole('button', { name: 'Save site settings' }).click();
  await expect(page.getByRole('status')).toContainText('Site settings saved.');
  await page.goto('/');
  await expect(page.locator('#skills')).toHaveCount(0);

  await page.goto('/admin/site');
  const skillsAgain = page.getByLabel('Skills');
  await expect(skillsAgain).not.toBeChecked();
  await skillsAgain.check();
  await page.getByRole('button', { name: 'Save site settings' }).click();
  await expect(page.getByRole('status')).toContainText('Site settings saved.');
  await page.goto('/');
  await expect(page.locator('#skills')).toBeVisible();
  await expect(page.locator('#skills li')).toHaveCount(30);
});

test('projects: create, publish, unpublish, and private visibility flow', async ({
  browser,
  request,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill(projectSlug);
  await page.getByLabel('Name').fill(projectName);
  await page.getByLabel('Public URL').fill(projectUrl);
  await page.getByLabel('Description (EN)').fill(projectEn);
  await page.getByRole('tab', { name: 'Dansk' }).click();
  await page.getByLabel('Description (DA)').fill(projectDa);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/admin\/projects$/);
  await expect(
    page.locator('[data-testid="project-row"]', { hasText: projectName }),
  ).toBeVisible();

  await page.goto('/');
  const enCard = page.locator('#projects article', { hasText: projectName });
  await expect(enCard).toContainText(projectEn);
  await expect(enCard.locator(`a[href="${projectUrl}"]`)).toHaveCount(1);
  await page.goto('/da');
  const daCard = page.locator('#projects article', { hasText: projectName });
  await expect(daCard).toContainText(projectDa);
  let me = await (await request.get('/me')).json();
  expect(
    me.projects.find(
      (project: { name: string }) => project.name === projectName,
    ),
  ).toMatchObject({
    name: projectName,
    url: projectUrl,
    description: projectEn,
  });

  await page.goto('/admin/projects');
  await page
    .locator('[data-testid="project-row"]', { hasText: projectName })
    .getByRole('link', { name: `Edit ${projectName}` })
    .click();
  await expect(page).toHaveURL(/\/admin\/projects\/\d+$/);
  await page.getByLabel('Published').uncheck();
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('status')).toContainText('Project saved.');
  for (const path of ['/', '/da']) {
    await page.goto(path);
    await expect(
      page.locator('#projects article', { hasText: projectName }),
    ).toHaveCount(0);
  }
  me = await (await request.get('/me')).json();
  expect(
    me.projects.find(
      (project: { name: string }) => project.name === projectName,
    ),
  ).toBeUndefined();

  await page.goto('/admin/projects');
  await page
    .locator('[data-testid="project-row"]', { hasText: projectName })
    .getByRole('link', { name: `Edit ${projectName}` })
    .click();
  await page.getByLabel('Visibility').selectOption('private');
  await expect(page.getByLabel('Public URL')).toBeDisabled();
  await page.getByLabel('Published').check();
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('status')).toContainText('Project saved.');
  for (const path of ['/', '/da']) {
    await page.goto(path);
    const card = page.locator('#projects article', { hasText: projectName });
    await expect(card).toBeVisible();
    await expect(card).toContainText(/private|privat/i);
    await expect(card.locator('a[href]')).toHaveCount(0);
  }
  me = await (await request.get('/me')).json();
  expect(
    me.projects.find(
      (project: { name: string }) => project.name === projectName,
    ),
  ).toEqual({
    name: projectName,
    url: null,
    description: projectEn,
  });
});

test('projects: rejects javascript URL and saves nothing', async ({
  browser,
  request,
}) => {
  const page = await openAdminPage(browser);
  const badName = 'e2e bad url project';
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill('e2e-bad-url');
  await page.getByLabel('Name').fill(badName);
  await page.getByLabel('Public URL').fill('javascript:alert(1)');
  await page.getByLabel('Description (EN)').fill('should not save');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.admin-error')).toContainText(
    'URL must use http or https',
  );
  await expect(page).toHaveURL(/\/admin\/projects\/new$/);
  await page.goto('/');
  await expect(
    page.locator('#projects article', { hasText: badName }),
  ).toHaveCount(0);
  const me = await (await request.get('/me')).json();
  expect(
    me.projects.find((project: { name: string }) => project.name === badName),
  ).toBeUndefined();
});

test('projects: reorder with up/down buttons and delete removes from public pages', async ({
  browser,
  request,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/projects');
  const rows = page.locator('[data-testid="project-row"]');
  await expect(rows.first()).toContainText('atlascmdb');
  await rows
    .first()
    .getByRole('button', { name: 'Move atlascmdb down' })
    .click();
  await expect(rows.first()).toContainText('clutch');
  await page.goto('/');
  expect((await publicProjectNames(page)).slice(0, 2)).toEqual([
    'clutch',
    'atlascmdb',
  ]);

  await page.goto('/admin/projects');
  await page
    .locator('[data-testid="project-row"]', { hasText: 'atlascmdb' })
    .getByRole('button', { name: 'Move atlascmdb up' })
    .click();
  await expect(rows.first()).toContainText('atlascmdb');
  await page.goto('/');
  expect((await publicProjectNames(page)).slice(0, 2)).toEqual([
    'atlascmdb',
    'clutch',
  ]);

  await page.goto('/admin/projects');
  const row = page.locator('[data-testid="project-row"]', {
    hasText: projectName,
  });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: `Delete ${projectName}` }).click();
  await row
    .getByRole('button', { name: `Confirm delete ${projectName}` })
    .click();
  await expect(
    page.locator('[data-testid="project-row"]', { hasText: projectName }),
  ).toHaveCount(0);
  for (const path of ['/', '/da']) {
    await page.goto(path);
    await expect(
      page.locator('#projects article', { hasText: projectName }),
    ).toHaveCount(0);
  }
  const me = await (await request.get('/me')).json();
  expect(
    me.projects.find(
      (project: { name: string }) => project.name === projectName,
    ),
  ).toBeUndefined();
});

test('admin content pages fit a 390px viewport with 16px inputs', async ({
  browser,
}) => {
  const page = await openAdminPage(browser, {
    viewport: { width: 390, height: 844 },
  });
  for (const path of [
    '/admin/profile',
    '/admin/projects',
    '/admin/projects/new',
    '/admin/site',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const sizes = await page
      .locator('input:not([type="hidden"]), select, textarea')
      .evaluateAll((elements) =>
        elements.map((element) =>
          parseFloat(getComputedStyle(element).fontSize),
        ),
      );
    for (const size of sizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
  }
  await page.goto('/admin/profile');
  await expect(page.getByLabel('Tagline (EN)')).toBeVisible();
  await expect(page.getByLabel('Tagline (DA)')).toBeVisible();
});
