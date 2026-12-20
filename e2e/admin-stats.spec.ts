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

let storageState: Awaited<ReturnType<BrowserContext['storageState']>>;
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

test('dashboard shows resources, storage, trends, and recent changes', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  const response = await page.goto('/admin');
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { name: 'Dashboard', level: 1 }),
  ).toBeVisible();

  const resources = page.locator(
    'section[aria-labelledby="resources-heading"]',
  );
  await expect(
    resources.getByRole('heading', { name: 'Resources', level: 2 }),
  ).toBeVisible();
  for (const label of [
    'CPU',
    'Memory',
    '/data',
    'DB / WAL / SHM',
    'Uptime',
    'Network',
  ]) {
    await expect(resources.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(resources).toContainText('Sampler status:');

  const storage = page.locator('section[aria-labelledby="storage-heading"]');
  await expect(
    storage.getByRole('heading', { name: 'Storage', level: 2 }),
  ).toBeVisible();
  await expect(storage.getByText('DB file', { exact: true })).toBeVisible();
  await expect(storage.getByText('projects', { exact: true })).toBeVisible();

  const trends = page.locator(
    'section[aria-labelledby="resource-history-heading"]',
  );
  await expect(
    trends.getByRole('heading', { name: 'Resource trends', level: 2 }),
  ).toBeVisible();
  await expect(trends.locator('.admin-chart')).toHaveCount(5);
  await expect(trends.locator('svg[role="img"]')).toHaveCount(5);
  await expect(trends.locator('svg polyline')).toHaveCount(5);
  await expect(trends.locator('.admin-chart-summary').first()).toContainText(
    'now',
  );

  await expect(
    page.getByRole('heading', { name: 'Recent changes', level: 2 }),
  ).toBeVisible();
  await expect(page.locator('.admin-error')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Application error');
  await expect(page.locator('body')).not.toContainText('Internal Server Error');
});

test('range selector updates the URL and keeps rendering trends', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin');
  await page.getByRole('link', { name: '7d', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\?range=7d$/);
  const trends = page.locator(
    'section[aria-labelledby="resource-history-heading"]',
  );
  await expect(
    trends.getByRole('heading', { name: 'Resource trends', level: 2 }),
  ).toBeVisible();
  await expect(trends.locator('.admin-chart')).toHaveCount(5);
  await expect(trends.locator('svg polyline')).toHaveCount(5);
  await expect(
    trends.getByRole('link', { name: '7d', exact: true }),
  ).toHaveAttribute('aria-current', 'true');
});

test('dashboard fits 390px and 320px viewports without horizontal scroll', async ({
  browser,
}) => {
  for (const width of [390, 320]) {
    const page = await openAdminPage(browser, {
      viewport: { width, height: 844 },
    });
    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { name: 'Dashboard', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Resource trends', level: 2 }),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
    const bodyFontSize = await page.evaluate(() =>
      parseFloat(getComputedStyle(document.body).fontSize),
    );
    expect(bodyFontSize).toBeGreaterThanOrEqual(16);
    const linkHeights = await page
      .locator('.admin-range-link')
      .evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      );
    expect(linkHeights.length).toBeGreaterThan(0);
    for (const height of linkHeights) {
      expect(height).toBeGreaterThanOrEqual(44);
    }
  }
});
