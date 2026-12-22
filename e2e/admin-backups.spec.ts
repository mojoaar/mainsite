import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { freshTotpCode } from './helpers/totp';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const adminPassword = 'e2e-admin-pass';
const changedTagline = 'e2e backups changed tagline';
const seedTagline = '// enterprise it leader & open-source tinkerer';

let sharedContext: BrowserContext | undefined;
let sharedPage: Page | undefined;
let totpSecret = '';
let enrollStep = -1;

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

  totpSecret = (await page.getByTestId('enroll-secret').innerText()).trim();
  expect(totpSecret).toMatch(/^[A-Z2-7]+$/);
  const { code, step } = await freshTotpCode(totpSecret, {
    minRemainingMs: 10000,
  });
  enrollStep = step;
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify and enable' }).click();
  await expect(page.getByTestId('recovery-codes')).toBeVisible();
  await page.getByTestId('enroll-continue').click();
  await expect(page).toHaveURL(/\/admin$/);
});

test.afterAll(async () => {
  await sharedContext?.close();
  resetAdmin();
});

test('backups page fits a 390px viewport without horizontal scroll', async ({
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
    await page.goto('/admin/backups');
    await expect(
      page.getByRole('heading', { name: 'Backups', level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId('backup-health-card')).toBeVisible();
    // Unconfigured targets have no Browse link and show a clear message.
    await expect(page.getByRole('link', { name: 'Browse' })).toHaveCount(0);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    await page.goto('/admin/backups?target=webdav');
    await expect(page.getByRole('alert')).toContainText(
      'Target is not configured.',
    );
  } finally {
    await context.close();
  }
});

test('create a backup, edit the tagline, restore, and verify the revert', async () => {
  const page = sharedPage!;
  await page.goto('/admin/backups');
  await expect(
    page.getByRole('heading', { name: 'Backups', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('BACKUP_LOCAL_RETENTION_DAYS')).toBeVisible();

  // Create a backup and verify it appears in both the local and run tables.
  await page.getByTestId('create-backup-button').click();
  await expect(page.getByTestId('backup-message')).toContainText(
    'Backup created:',
  );
  const localRow = page.locator('[data-testid="local-backup-row"]');
  await expect(localRow).toHaveCount(1);
  await expect(
    localRow.first().getByRole('link', { name: 'Download' }),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="backup-run-row"]').first(),
  ).toContainText('manual');

  // Change the public tagline through the admin UI.
  await page.goto('/admin/profile');
  await page.getByLabel('Tagline (EN)').fill(changedTagline);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved.');
  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(changedTagline);

  // Restore the backup, which signs out the current session.
  await page.goto('/admin/backups');
  await localRow.first().getByLabel('Type RESTORE to confirm').fill('RESTORE');
  await localRow
    .first()
    .getByRole('button', { name: /Restore/ })
    .click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  // Sign in again with a fresh TOTP code for the enrolled secret.
  await page.locator('#login-username').fill('admin');
  await page.locator('#login-password').fill(adminPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  const { code } = await freshTotpCode(totpSecret, {
    afterStep: enrollStep,
    minRemainingMs: 12000,
  });
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // The restored database reverts the tagline to the seeded value.
  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(seedTagline);
});
