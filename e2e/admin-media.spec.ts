import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { freshTotpCode } from './helpers/totp';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const adminPassword = 'e2e-admin-pass';

let sharedContext: BrowserContext | undefined;
let sharedPage: Page | undefined;
let enrolledContext: BrowserContext | undefined;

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
  sharedContext = await browser.newContext({ baseURL });
  sharedPage = await sharedContext.newPage();
  const page = sharedPage;

  await page.goto('/admin/login');
  await page.locator('#login-username').fill('admin');
  await page.locator('#login-password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/admin\/enroll$/);

  const secret = (await page.getByTestId('enroll-secret').innerText()).trim();
  const { code } = await freshTotpCode(secret, { minRemainingMs: 10000 });
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(page.getByTestId('recovery-codes')).toBeVisible();
  await page.getByTestId('enroll-continue').click();
  await expect(page).toHaveURL(/\/admin$/);

  // The enrolled, signed-in context is reused for the media flow tests.
  enrolledContext = await browser.newContext({
    baseURL,
    storageState: await sharedContext.storageState(),
  });
});

test.afterAll(async () => {
  await enrolledContext?.close();
  await sharedContext?.close();
  resetAdmin();
});

test('media page fits a 390px viewport without horizontal scroll', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const context = await browser.newContext({
    baseURL,
    storageState: await sharedContext!.storageState(),
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/admin/media');
    await expect(
      page.getByRole('heading', { name: 'Media', level: 1 }),
    ).toBeVisible();
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  } finally {
    await context.close();
  }
});

test('upload, copy, update alt text, serve, and delete an asset', async ({
  request,
}) => {
  const page = await enrolledContext!.newPage();
  await page.goto('/admin/media');
  await expect(
    page.getByRole('heading', { name: 'Media', level: 1 }),
  ).toBeVisible();

  // Upload the seeded avatar PNG through the file input.
  await page
    .getByTestId('media-file-input')
    .setInputFiles('public/avatar-2024.png');
  await page.getByTestId('media-upload-button').click();
  await expect(page.getByTestId('media-message')).toContainText(
    'Uploaded /media/',
  );

  // The new asset card shows the public URL with a copy button.
  const card = page.getByTestId('media-asset-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('button', { name: 'Copy URL' })).toBeVisible();
  const url = (await card.locator('code').first().innerText()).trim();
  expect(url).toMatch(/^\/media\/.+\.png$/);

  // The public media route serves the uploaded bytes.
  const served = await request.get(url);
  expect(served.status()).toBe(200);

  // Alt text can be updated per asset and survives a reload.
  await card.getByLabel('Alt text (EN)').fill('e2e media alt en');
  await card.getByLabel('Alt text (DA)').fill('e2e media alt da');
  await card.getByRole('button', { name: /Save alt text/ }).click();
  await expect(card.getByRole('status')).toContainText('Alt text updated.');
  await page.goto('/admin/media');
  const reloadedCard = page.getByTestId('media-asset-card');
  await expect(reloadedCard).toHaveCount(1);
  await expect(reloadedCard.getByLabel('Alt text (EN)')).toHaveValue(
    'e2e media alt en',
  );
  await expect(reloadedCard.getByLabel('Alt text (DA)')).toHaveValue(
    'e2e media alt da',
  );

  // Deleting removes the card and the public route returns 404.
  await reloadedCard
    .getByRole('button', { name: 'Delete avatar-2024.png' })
    .click();
  await reloadedCard
    .getByRole('button', { name: 'Confirm delete avatar-2024.png' })
    .click();
  await expect(page.getByTestId('media-asset-card')).toHaveCount(0);
  await expect(page.getByText('No media uploaded yet.')).toBeVisible();
  const gone = await request.get(url);
  expect(gone.status()).toBe(404);
});
