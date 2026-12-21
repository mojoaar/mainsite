import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type BrowserContext } from '@playwright/test';
import { freshTotpCode } from './helpers/totp';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const adminPassword = 'e2e-admin-pass';
const projectName = 'e2e cover project';
const projectSlug = 'e2e-cover-project';
const projectEn = 'e2e cover project english description';

let sharedContext: BrowserContext | undefined;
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
  const page = await sharedContext.newPage();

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

test('assign a cover image to a project and verify the public card', async ({
  request,
  browser,
}) => {
  const page = await enrolledContext!.newPage();

  // Upload an asset and set alt text in both locales.
  await page.goto('/admin/media');
  await page
    .getByTestId('media-file-input')
    .setInputFiles('public/avatar-2024.png');
  await page.getByTestId('media-upload-button').click();
  await expect(page.getByTestId('media-message')).toContainText(
    'Uploaded /media/',
  );
  const assetCard = page.getByTestId('media-asset-card');
  await expect(assetCard).toHaveCount(1);
  await assetCard.getByLabel('Alt text (EN)').fill('cover alt en');
  await assetCard.getByLabel('Alt text (DA)').fill('cover alt da');
  await assetCard.getByRole('button', { name: /Save alt text/ }).click();
  await expect(assetCard.getByRole('status')).toContainText(
    'Alt text updated.',
  );

  // Create a project and assign the uploaded asset as its cover.
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill(projectSlug);
  await page.getByLabel('Name').fill(projectName);
  await page.getByLabel('Description (EN)').fill(projectEn);
  await page.getByLabel('Cover image').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/admin\/projects$/);

  // The public card renders the cover image with localized alt text.
  await page.goto('/');
  const card = page.locator('#projects article', { hasText: projectName });
  await expect(card).toBeVisible();
  const img = card.locator('.or-card__media img');
  await expect(img).toBeVisible();
  const src = (await img.getAttribute('src')) as string;
  const alt = (await img.getAttribute('alt')) as string;
  expect(alt).toBe('cover alt en');
  const served = await request.get(src);
  expect(served.status()).toBe(200);

  await page.goto('/da');
  const daCard = page.locator('#projects article', { hasText: projectName });
  await expect(daCard.locator('.or-card__media img')).toHaveAttribute(
    'alt',
    'cover alt da',
  );

  // The /me contract keeps the exact project keys, with no coverImage leak.
  const me = await (await request.get('/me')).json();
  const meProject = me.projects.find(
    (project: { name: string }) => project.name === projectName,
  );
  expect(meProject).toEqual({
    name: projectName,
    url: null,
    description: projectEn,
  });
  expect(Object.keys(meProject)).toEqual(['name', 'url', 'description']);

  // 390px viewport must not overflow horizontally on the public site or form.
  const narrowContext = await browser.newContext({
    baseURL: test.info().project.use.baseURL as string,
    storageState: await enrolledContext!.storageState(),
    viewport: { width: 390, height: 844 },
  });
  try {
    const narrow = await narrowContext.newPage();
    await narrow.goto('/');
    const publicOverflow = await narrow.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(publicOverflow.scrollWidth).toBeLessThanOrEqual(
      publicOverflow.innerWidth,
    );
    await narrow.goto('/admin/projects/new');
    const adminOverflow = await narrow.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(adminOverflow.scrollWidth).toBeLessThanOrEqual(
      adminOverflow.innerWidth,
    );
  } finally {
    await narrowContext.close();
  }

  // Clean up: delete the project, then the asset.
  await page.goto('/admin/projects');
  const row = page.locator('[data-testid="project-row"]', {
    hasText: projectName,
  });
  await row.getByRole('button', { name: `Delete ${projectName}` }).click();
  await row
    .getByRole('button', { name: `Confirm delete ${projectName}` })
    .click();
  await expect(
    page.locator('[data-testid="project-row"]', { hasText: projectName }),
  ).toHaveCount(0);

  await page.goto('/admin/media');
  const card2 = page.getByTestId('media-asset-card');
  await card2.getByRole('button', { name: 'Delete avatar-2024.png' }).click();
  await card2
    .getByRole('button', { name: 'Confirm delete avatar-2024.png' })
    .click();
  await expect(page.getByTestId('media-asset-card')).toHaveCount(0);
});
