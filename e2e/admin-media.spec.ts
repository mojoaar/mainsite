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

test('shows asset usage, guards in-use delete, and cleans up unused assets', async ({
  browser,
}) => {
  const page = await enrolledContext!.newPage();
  const slug = `e2e-usage-${Date.now()}`;

  // Upload an asset that will remain unused.
  await page.goto('/admin/media');
  await page
    .getByTestId('media-file-input')
    .setInputFiles('public/avatar-2024.png');
  await page.getByTestId('media-upload-button').click();
  await expect(page.getByTestId('media-message')).toContainText(
    'Uploaded /media/',
  );

  // Upload a second asset to use as a project cover.
  await page
    .getByTestId('media-file-input')
    .setInputFiles('public/apple-touch-icon.png');
  await page.getByTestId('media-upload-button').click();
  await expect(page.getByTestId('media-message')).toContainText(
    'Uploaded /media/',
  );

  const unusedCard = page.getByTestId('media-asset-card').filter({
    hasText: 'avatar-2024.png',
  });
  const coverCard = page.getByTestId('media-asset-card').filter({
    hasText: 'apple-touch-icon.png',
  });
  await expect(unusedCard.getByTestId('media-asset-usage')).toHaveText(
    'Unused',
  );
  await expect(coverCard.getByTestId('media-asset-usage')).toHaveText('Unused');

  // Assign the second asset as a project cover (newest asset is index 1).
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill(slug);
  await page.getByLabel('Name').fill('Usage Test Project');
  await page.getByLabel('Description (EN)').fill('Project using cover asset.');
  await page.getByLabel('Cover image').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/admin\/projects$/);

  // Verify usage label on /admin/media and that delete is guarded.
  await page.goto('/admin/media');
  await expect(coverCard.getByTestId('media-asset-usage')).toContainText(
    `Used by projects: ${slug}`,
  );
  await expect(unusedCard.getByTestId('media-asset-usage')).toHaveText(
    'Unused',
  );

  await coverCard
    .getByRole('button', { name: 'Delete apple-touch-icon.png' })
    .click();
  await coverCard
    .getByRole('button', { name: 'Confirm delete apple-touch-icon.png' })
    .click();
  await expect(coverCard.getByRole('alert')).toContainText('Asset is in use');

  // Verify 390px mobile viewport has no horizontal overflow with cards and cleanup button.
  const narrowContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL as string,
    storageState: await enrolledContext!.storageState(),
    viewport: { width: 390, height: 844 },
  });
  try {
    const narrowPage = await narrowContext.newPage();
    await narrowPage.goto('/admin/media');
    await expect(narrowPage.getByTestId('media-cleanup-button')).toBeVisible();
    const { scrollWidth, innerWidth } = await narrowPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  } finally {
    await narrowContext.close();
  }

  // Click Delete unused and confirm only the unused asset disappears.
  await page.getByTestId('media-cleanup-button').click();
  await page.getByTestId('media-cleanup-confirm').click();
  await expect(unusedCard).toHaveCount(0);
  await expect(coverCard).toHaveCount(1);
  await expect(page.getByTestId('media-cleanup-button')).toHaveCount(0);

  // Clean up: delete the project, then the remaining asset.
  await page.goto('/admin/projects');
  const projectRow = page.locator('[data-testid="project-row"]', {
    hasText: 'Usage Test Project',
  });
  await projectRow
    .getByRole('button', { name: 'Delete Usage Test Project' })
    .click();
  await projectRow
    .getByRole('button', { name: 'Confirm delete Usage Test Project' })
    .click();
  await expect(projectRow).toHaveCount(0);

  await page.goto('/admin/media');
  await coverCard
    .getByRole('button', { name: 'Delete apple-touch-icon.png' })
    .click();
  await coverCard
    .getByRole('button', { name: 'Confirm delete apple-touch-icon.png' })
    .click();
  await expect(page.getByTestId('media-asset-card')).toHaveCount(0);
});
