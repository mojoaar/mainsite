import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { freshTotpCode } from './helpers/totp';

test.describe.configure({ mode: 'serial', timeout: 120_000 });

const initialPassword = 'e2e-admin-pass';
const nextPassword = 'e2e-admin-pass-2';

let sharedContext: BrowserContext | undefined;
let sharedPage: Page | undefined;
let currentPassword = initialPassword;
let totpSecret = '';
let recoveryCodes: string[] = [];
let lastTotpStep = -1;

async function getSharedPage(browser: Browser, baseURL: string): Promise<Page> {
  if (!sharedPage) {
    sharedContext = await browser.newContext({ baseURL });
    sharedPage = await sharedContext.newPage();
  }
  return sharedPage;
}

test.afterAll(async () => {
  await sharedContext?.close();
});

async function submitPassword(page: Page, password: string) {
  await page.locator('#login-username').fill('admin');
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
}

async function expectTableFits(page: Page) {
  const wraps = page.locator('.admin-table-wrap');
  if ((await wraps.count()) === 0) return;
  const allFit = await wraps.evaluateAll((elements) =>
    elements.every((element) => element.scrollWidth <= element.clientWidth + 1),
  );
  expect(allFit).toBe(true);
}

test('unauthenticated /admin redirects to login with noindex', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/i,
  );
  await expect(page.getByLabel('Username')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
});

test('bootstrap login forces enrollment and shows recovery codes once', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.goto('/admin/login');
  await submitPassword(page, initialPassword);
  await expect(page).toHaveURL(/\/admin\/enroll$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/i,
  );
  await expect(page.getByTestId('enroll-qr')).toBeVisible();
  await expect(page.getByTestId('enroll-qr')).toHaveAttribute(
    'src',
    /^data:image\/png;base64,/,
  );
  totpSecret = (await page.getByTestId('enroll-secret').innerText()).trim();
  expect(totpSecret).toMatch(/^[A-Z2-7]+$/);

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/enroll$/);
  await page.goto('/admin/tokens');
  await expect(page).toHaveURL(/\/admin\/enroll$/);
  await page.goto('/admin/enroll');
  await expect(page.getByTestId('enroll-qr')).toBeVisible();
  totpSecret = (await page.getByTestId('enroll-secret').innerText()).trim();

  const { code, step } = await freshTotpCode(totpSecret, {
    minRemainingMs: 10000,
  });
  lastTotpStep = step;
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify and enable' }).click();

  const codesList = page.getByTestId('recovery-codes');
  await expect(codesList).toBeVisible();
  const codes = await codesList.locator('code').allInnerTexts();
  expect(codes).toHaveLength(8);
  recoveryCodes = codes.map((value) => value.trim());

  await page.getByTestId('enroll-continue').click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/i,
  );

  await page.goto('/admin/enroll');
  await expect(page).toHaveURL(/\/admin$/);
});

test('login with password and fresh TOTP works once and replay fails elsewhere', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.getByTestId('admin-user-menu-trigger').click();
  await page
    .locator('.admin-user-menu__panel')
    .getByTestId('logout-button')
    .click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await submitPassword(page, currentPassword);
  await expect(page.getByLabel('Verification code')).toBeVisible();
  const { code, step } = await freshTotpCode(totpSecret, {
    afterStep: lastTotpStep,
    minRemainingMs: 12000,
  });
  lastTotpStep = step;
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  const otherContext = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherContext.newPage();
    await otherPage.goto('/admin/login');
    await submitPassword(otherPage, currentPassword);
    await otherPage.getByLabel('Verification code').fill(code);
    await otherPage.getByRole('button', { name: 'Verify' }).click();
    await expect(otherPage.locator('.admin-error')).toContainText(
      'Invalid code.',
    );
    await expect(otherPage).not.toHaveURL(/\/admin$/);
  } finally {
    await otherContext.close();
  }
});

test('API tokens show plaintext once, list prefix and scope, and revoke', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.goto('/admin/tokens');
  await expect(page.getByRole('heading', { name: 'API tokens' })).toBeVisible();

  await page.getByLabel('Token name').fill('e2e read token');
  await page.getByLabel('Scope').selectOption('read');
  await page.getByRole('button', { name: 'Create token' }).click();

  const plaintext = (
    await page.getByTestId('token-plaintext').innerText()
  ).trim();
  expect(plaintext).toMatch(/^mst_[A-Za-z0-9_-]{43}$/);
  const prefix = plaintext.slice(0, 12);

  const row = page.locator('tbody tr', { hasText: 'e2e read token' });
  await expect(row).toBeVisible();
  await expect(row).toContainText(prefix);
  await expect(row).toContainText('read');

  await page.reload();
  await expect(page.getByTestId('token-plaintext')).toHaveCount(0);
  await expect(page.getByText(plaintext)).toHaveCount(0);

  const rowAfterReload = page.locator('tbody tr', {
    hasText: 'e2e read token',
  });
  await expect(rowAfterReload).toContainText(prefix);
  await expect(rowAfterReload).toContainText('read');
  await expect(rowAfterReload.getByTestId('token-status')).toHaveText('Active');

  await rowAfterReload.getByRole('button', { name: /Revoke/ }).click();
  await expect(rowAfterReload.getByTestId('token-status')).toHaveText(
    'Revoked',
  );
  await expect(
    rowAfterReload.getByRole('button', { name: /Revoke/ }),
  ).toHaveCount(0);
});

test('account: sign out all sessions invalidates another context, recovery code works once, password change', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  const otherContext = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherContext.newPage();
    await otherPage.goto('/admin/login');
    await submitPassword(otherPage, currentPassword);
    await expect(otherPage.getByLabel('Verification code')).toBeVisible();
    await otherPage
      .getByRole('button', { name: 'Use a recovery code' })
      .click();
    await otherPage.getByLabel('Recovery code').fill(recoveryCodes[1]);
    await otherPage.getByRole('button', { name: 'Verify' }).click();
    await expect(otherPage).toHaveURL(/\/admin$/);

    await page.goto('/admin/account');
    await page.getByTestId('sign-out-all').click();
    await expect(page).toHaveURL(/\/admin\/login$/);

    await otherPage.goto('/admin');
    await expect(otherPage).toHaveURL(/\/admin\/login$/);
  } finally {
    await otherContext.close();
  }

  await submitPassword(page, currentPassword);
  await expect(page.getByLabel('Verification code')).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCodes[0]);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  const reuseContext = await browser.newContext({ baseURL });
  try {
    const reusePage = await reuseContext.newPage();
    await reusePage.goto('/admin/login');
    await submitPassword(reusePage, currentPassword);
    await expect(reusePage.getByLabel('Verification code')).toBeVisible();
    await reusePage
      .getByRole('button', { name: 'Use a recovery code' })
      .click();
    await reusePage.getByLabel('Recovery code').fill(recoveryCodes[0]);
    await reusePage.getByRole('button', { name: 'Verify' }).click();
    await expect(reusePage.locator('.admin-error')).toContainText(
      'Invalid code.',
    );
  } finally {
    await reuseContext.close();
  }

  await page.goto('/admin/account');
  await page.locator('#current-password').fill(currentPassword);
  await page.locator('#new-password').fill(nextPassword);
  await page.locator('#confirm-password').fill(nextPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);

  await submitPassword(page, currentPassword);
  await expect(page.locator('.admin-error')).toContainText(
    'Invalid username or password.',
  );
  await submitPassword(page, nextPassword);
  await expect(page.getByLabel('Verification code')).toBeVisible();
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCodes[2]);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  currentPassword = nextPassword;
});

test('admin user menu links to profile and updates display name and avatar', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.goto('/admin');
  await expect(page.getByTestId('admin-user-name')).toHaveText('admin');

  await page.getByTestId('admin-user-menu-trigger').click();
  await page.getByTestId('admin-account-link').click();
  await expect(page).toHaveURL(/\/admin\/account$/);

  await page.locator('#admin-display-name').fill('Site Admin');
  await page.getByRole('button', { name: 'Save display name' }).click();
  await expect(page.getByTestId('display-name-success')).toBeVisible();
  await expect(page.getByTestId('admin-user-name')).toHaveText('Site Admin');
  await expect(page.getByTestId('admin-user-avatar-fallback')).toBeVisible();

  await page
    .locator('#admin-avatar-input')
    .setInputFiles('public/avatar-2024.png');
  await page.getByTestId('upload-avatar').click();
  await expect(page.getByTestId('avatar-upload-success')).toBeVisible();
  await expect(page.getByTestId('admin-user-avatar')).toBeVisible();
  await expect(page.getByTestId('account-avatar')).toBeVisible();
  const avatarResponse = await page.request.get('/admin/avatar');
  expect(avatarResponse.status()).toBe(200);
  expect(avatarResponse.headers()['content-type']).toBe('image/png');

  await page.getByTestId('remove-avatar').click();
  await expect(page.getByTestId('admin-user-avatar-fallback')).toBeVisible();
  await expect(page.getByTestId('account-avatar-fallback')).toBeVisible();

  await page.locator('#admin-display-name').fill('admin');
  await page.getByRole('button', { name: 'Save display name' }).click();
  await expect(page.getByTestId('admin-user-name')).toHaveText('admin');
});

test('admin pages fit a 390px viewport with 16px inputs', async ({
  browser,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  const page = await getSharedPage(browser, baseURL);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/admin', '/admin/tokens']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectTableFits(page);
    const sizes = await page
      .locator('input:not([type="hidden"]), select')
      .evaluateAll((elements) =>
        elements.map((element) =>
          parseFloat(getComputedStyle(element).fontSize),
        ),
      );
    for (const size of sizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
  }

  const anonContext = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
  });
  try {
    const anonPage = await anonContext.newPage();
    await anonPage.goto('/admin/login');
    await expect(anonPage.getByLabel('Username')).toBeVisible();
    await expectNoHorizontalScroll(anonPage);
    const sizes = await anonPage
      .locator('input:not([type="hidden"])')
      .evaluateAll((elements) =>
        elements.map((element) =>
          parseFloat(getComputedStyle(element).fontSize),
        ),
      );
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size).toBeGreaterThanOrEqual(16);
    }
  } finally {
    await anonContext.close();
  }
});
