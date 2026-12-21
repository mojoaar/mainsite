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
const experienceCompany = 'e2e company';
const experienceRoleEn = 'e2e role';
const experienceRoleDa = 'e2e dansk rolle';
const experienceDescriptionEn = 'e2e role description';
const experienceDescriptionDa = 'e2e dansk rollebeskrivelse';
const experienceStart = '2024-03-01';
const experienceEnd = '2025-06-30';
const skillName = 'e2e skill';
const skillLabelDa = 'e2e dansk label';
const changedProfileTagline = 'e2e changed tagline';
const restoreProjectName = 'e2e restore project';
const restoreProjectSlug = 'e2e-restore-project';
const restoreProjectEn = 'e2e restore english';
const restoreProjectDa = 'e2e restore dansk';
const restoreProjectUrl = 'https://example.com/e2e-restore-project';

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

async function expectAdminTableFits(page: Page) {
  const wraps = page.locator('.admin-table-wrap');
  expect(await wraps.count()).toBeGreaterThan(0);
  const allFit = await wraps.evaluateAll((elements) =>
    elements.every((element) => element.scrollWidth <= element.clientWidth + 1),
  );
  expect(allFit).toBe(true);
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

test('profile: empty EN tagline saves, omits the terminal, and DA copy still renders', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/profile');
  await page.getByLabel('Tagline (EN)').fill('');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved.');
  await expect(page.locator('.admin-error')).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveCount(0);
  await page.goto('/da');
  await expect(page.locator('.or-terminal__text')).toHaveText(profileDaTagline);

  await page.goto('/admin/profile');
  await page.getByLabel('Tagline (EN)').fill(profileEnTagline);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved.');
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
  await expect(page.locator('#skills li')).toHaveCount(36);
});

test('site settings: locale tabs support arrow, Home, and End keys', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/site');
  const enTab = page.getByRole('tab', { name: 'English' });
  const daTab = page.getByRole('tab', { name: 'Dansk' });
  await enTab.focus();
  await expect(enTab).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(daTab).toHaveAttribute('aria-selected', 'true');
  await expect(daTab).toBeFocused();
  await expect(page.getByTestId('locale-panel-da')).toHaveAttribute(
    'data-active',
    'true',
  );
  await page.keyboard.press('ArrowLeft');
  await expect(enTab).toHaveAttribute('aria-selected', 'true');
  await expect(enTab).toBeFocused();
  await page.keyboard.press('End');
  await expect(daTab).toHaveAttribute('aria-selected', 'true');
  await expect(daTab).toBeFocused();
  await page.keyboard.press('Home');
  await expect(enTab).toHaveAttribute('aria-selected', 'true');
  await expect(enTab).toBeFocused();
});

test('site settings: keeps all sections unchecked after a validation error', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/site');
  const siteName = page.getByLabel('Site name');
  const originalName = await siteName.inputValue();
  const sectionLabels = ['Home', 'Projects', 'About', 'Experience', 'Skills'];
  for (const label of sectionLabels) {
    await page.getByLabel(label).uncheck();
  }
  await siteName.fill('');
  await page.getByRole('button', { name: 'Save site settings' }).click();
  await expect(page.locator('.admin-field-error')).toContainText(
    'This field is required.',
  );
  for (const label of sectionLabels) {
    await expect(page.getByLabel(label)).not.toBeChecked();
  }
  await siteName.fill(originalName);
  for (const label of sectionLabels) {
    await page.getByLabel(label).check();
  }
  await page.getByRole('button', { name: 'Save site settings' }).click();
  await expect(page.getByRole('status')).toContainText('Site settings saved.');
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

test('projects: preserves typed translations and publish state after a validation error', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill('e2e-preserve');
  await page.getByLabel('Name').fill('e2e preserve project');
  await page.getByLabel('Public URL').fill('javascript:alert(1)');
  await page.getByLabel('Description (EN)').fill('preserve en desc');
  await page.getByRole('tab', { name: 'Dansk' }).click();
  await page.getByLabel('Description (DA)').fill('preserve da desc');
  await page.getByLabel('Published').uncheck();
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.admin-error')).toContainText(
    'URL must use http or https',
  );

  await expect(page.getByLabel('Name')).toHaveValue('e2e preserve project');
  await expect(page.getByLabel('Public URL')).toHaveValue(
    'javascript:alert(1)',
  );
  await expect(page.getByLabel('Description (DA)')).toHaveValue(
    'preserve da desc',
  );
  await page.getByRole('tab', { name: 'English' }).click();
  await expect(page.getByLabel('Description (EN)')).toHaveValue(
    'preserve en desc',
  );
  await expect(page.getByLabel('Published')).not.toBeChecked();

  await page.getByLabel('Public URL').fill('https://example.com/e2e-preserve');
  await page.getByLabel('Published').check();
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/admin\/projects$/);

  const createdRow = page.locator('[data-testid="project-row"]', {
    hasText: 'e2e preserve project',
  });
  await createdRow
    .getByRole('button', { name: 'Delete e2e preserve project' })
    .click();
  await createdRow
    .getByRole('button', { name: 'Confirm delete e2e preserve project' })
    .click();
  await expect(createdRow).toHaveCount(0);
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
    '/admin/experience',
    '/admin/experience/new',
    '/admin/skills',
    '/admin/skills/new',
    '/admin/revisions',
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

test('admin list tables fit 390px and 320px without nested horizontal scroll', async ({
  browser,
}) => {
  for (const width of [390, 320]) {
    const page = await openAdminPage(browser, {
      viewport: { width, height: 844 },
    });
    await page.goto('/admin/projects');
    await expectAdminTableFits(page);
    await expect(
      page
        .locator('[data-testid="project-row"]')
        .first()
        .getByRole('link', { name: /Edit/ }),
    ).toBeVisible();

    await page.goto('/admin/experience');
    await expectAdminTableFits(page);
    await expect(
      page
        .locator('[data-testid="experience-row"]')
        .first()
        .getByRole('link', { name: /Edit/ }),
    ).toBeVisible();

    await page.goto('/admin/skills');
    await expectAdminTableFits(page);
    await expect(
      page
        .locator('[data-testid="skill-row"]')
        .first()
        .getByRole('link', { name: /Edit/ }),
    ).toBeVisible();

    await page.goto('/admin/revisions');
    await expectAdminTableFits(page);
    await expect(
      page
        .locator('[data-testid="revision-row"]')
        .first()
        .getByRole('button', { name: 'Restore' }),
    ).toBeVisible();
    await page.close();
  }
});

test('experience: validate dates, create with EN/DA roles, reorder, and delete', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/experience');
  await expect(
    page.getByRole('heading', { name: 'Experience', level: 1 }),
  ).toBeVisible();
  await expect(
    page.locator('[data-testid="experience-row"]').first(),
  ).toContainText('JYSK');

  await page.goto('/admin/experience/new');
  await page.getByLabel('Company').fill('e2e invalid company');
  await page.getByLabel('Start date').fill('2025-06-01');
  await page.getByLabel('End date').fill('2025-01-01');
  await page.getByLabel('Role (EN)').fill('e2e invalid role');
  await page.getByRole('button', { name: 'Create experience' }).click();
  await expect(page.locator('.admin-error')).toContainText(
    'End date must not be before start date.',
  );
  await expect(page).toHaveURL(/\/admin\/experience\/new$/);
  await page.goto('/admin/experience');
  await expect(
    page.locator('[data-testid="experience-row"]', {
      hasText: 'e2e invalid company',
    }),
  ).toHaveCount(0);

  await page.goto('/admin/experience/new');
  await page.getByLabel('Company').fill(experienceCompany);
  await page.getByLabel('Start date').fill(experienceStart);
  await page.getByLabel('End date').fill(experienceEnd);
  await page.getByLabel('Role (EN)').fill(experienceRoleEn);
  await page.getByLabel('Description (EN)').fill(experienceDescriptionEn);
  await page.getByRole('tab', { name: 'Dansk' }).click();
  await page.getByLabel('Role (DA)').fill(experienceRoleDa);
  await page.getByLabel('Description (DA)').fill(experienceDescriptionDa);
  await page.getByRole('button', { name: 'Create experience' }).click();
  await expect(page).toHaveURL(/\/admin\/experience$/);
  const addedRow = page.locator('[data-testid="experience-row"]', {
    hasText: experienceCompany,
  });
  await expect(addedRow).toBeVisible();
  await expect(addedRow).toContainText('Mar 2024 - Jun 2025');

  await page.goto('/');
  await expect(
    page.locator('#experience [data-testid="experience-row"]', {
      hasText: experienceCompany,
    }),
  ).toContainText(experienceRoleEn);
  await expect(
    page.locator('#experience [data-testid="experience-row"]', {
      hasText: experienceCompany,
    }),
  ).toContainText(experienceDescriptionEn);
  await page.goto('/da');
  await expect(
    page.locator('#experience [data-testid="experience-row"]', {
      hasText: experienceCompany,
    }),
  ).toContainText(experienceRoleDa);
  await expect(
    page.locator('#experience [data-testid="experience-row"]', {
      hasText: experienceCompany,
    }),
  ).toContainText(experienceDescriptionDa);

  await page.goto('/admin/experience');
  const rowToMove = page.locator('[data-testid="experience-row"]', {
    hasText: experienceCompany,
  });
  await rowToMove
    .getByRole('button', { name: `Move ${experienceCompany} up` })
    .click();
  await expect(
    page.locator('[data-testid="experience-row"]').nth(7),
  ).toContainText(experienceCompany);
  await page.goto('/');
  const companies = (
    await page
      .locator(
        '#experience [data-testid="experience-row"] .or-timeline__company',
      )
      .allInnerTexts()
  ).map((name) => name.trim());
  expect(companies.slice(-2)).toEqual([
    experienceCompany,
    'Jydske Dragonregiment',
  ]);

  await page.goto('/admin/experience');
  const rowToDelete = page.locator('[data-testid="experience-row"]', {
    hasText: experienceCompany,
  });
  await rowToDelete
    .getByRole('button', { name: `Delete ${experienceCompany}` })
    .click();
  await rowToDelete
    .getByRole('button', { name: `Confirm delete ${experienceCompany}` })
    .click();
  await expect(
    page.locator('[data-testid="experience-row"]', {
      hasText: experienceCompany,
    }),
  ).toHaveCount(0);
  for (const path of ['/', '/da']) {
    await page.goto(path);
    await expect(
      page.locator('#experience [data-testid="experience-row"]', {
        hasText: experienceCompany,
      }),
    ).toHaveCount(0);
  }
});

test('skills: create with optional DA label, reorder, and delete', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/skills');
  await expect(
    page.getByRole('heading', { name: 'Skills', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('[data-testid="skill-row"]').first()).toContainText(
    'Active Directory',
  );

  await page.goto('/admin/skills/new');
  await page.getByLabel('Name').fill(skillName);
  await page.getByLabel('Label (DA)').fill(skillLabelDa);
  await page.getByRole('button', { name: 'Create skill' }).click();
  await expect(page).toHaveURL(/\/admin\/skills$/);
  const addedRow = page.locator('[data-testid="skill-row"]', {
    hasText: skillName,
  });
  await expect(addedRow).toBeVisible();
  await expect(addedRow).toContainText(skillLabelDa);

  await page.goto('/');
  await expect(
    page.locator('#skills li', { hasText: skillName }),
  ).toBeVisible();
  await page.goto('/da');
  await expect(
    page.locator('#skills li', { hasText: skillLabelDa }),
  ).toBeVisible();

  await page.goto('/admin/skills');
  await page
    .locator('[data-testid="skill-row"]', { hasText: skillName })
    .getByRole('button', { name: `Move ${skillName} up` })
    .click();
  await expect(page.locator('[data-testid="skill-row"]').nth(35)).toContainText(
    skillName,
  );
  await page.goto('/da');
  const skillTexts = (await page.locator('#skills li').allInnerTexts()).map(
    (text) =>
      text
        .replace(/\s+/g, ' ')
        .replace(/^\+\s*/, '')
        .trim(),
  );
  expect(skillTexts.slice(-2)).toEqual([skillLabelDa, 'Vendor Management']);

  await page.goto('/admin/skills');
  const rowToDelete = page.locator('[data-testid="skill-row"]', {
    hasText: skillName,
  });
  await rowToDelete
    .getByRole('button', { name: `Delete ${skillName}` })
    .click();
  await rowToDelete
    .getByRole('button', { name: `Confirm delete ${skillName}` })
    .click();
  await expect(
    page.locator('[data-testid="skill-row"]', { hasText: skillName }),
  ).toHaveCount(0);
  for (const path of ['/', '/da']) {
    await page.goto(path);
    await expect(
      page.locator('#skills li', { hasText: skillName }),
    ).toHaveCount(0);
    await expect(
      page.locator('#skills li', { hasText: skillLabelDa }),
    ).toHaveCount(0);
  }
});

test('revisions: restore a profile revision reverts public tagline and logs a new revision', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/profile');
  await page.getByLabel('Tagline (EN)').fill(changedProfileTagline);
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved.');
  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(
    changedProfileTagline,
  );

  await page.goto('/admin/revisions?entityType=profile&entityId=1');
  await expect(
    page.getByRole('heading', { name: 'Revisions', level: 1 }),
  ).toBeVisible();
  const rows = page.locator('[data-testid="revision-row"]');
  await expect(rows.first()).toContainText('profile #1');
  await expect(rows.first()).toContainText('update');
  await expect(rows.first()).toContainText('session');
  const before = await rows.count();

  await rows.first().getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('.admin-success')).toContainText(
    'Revision restored.',
  );
  await expect(page.locator('[data-testid="revision-row"]')).toHaveCount(
    before + 1,
  );
  const newest = page.locator('[data-testid="revision-row"]').first();
  await newest.locator('summary').click();
  await expect(newest).toContainText(changedProfileTagline);

  await page.goto('/');
  await expect(page.locator('.or-terminal__text')).toHaveText(profileEnTagline);
});

test('revisions: restore a deleted project reappears on public site and /me', async ({
  browser,
  request,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/projects/new');
  await page.getByLabel('Slug').fill(restoreProjectSlug);
  await page.getByLabel('Name').fill(restoreProjectName);
  await page.getByLabel('Public URL').fill(restoreProjectUrl);
  await page.getByLabel('Description (EN)').fill(restoreProjectEn);
  await page.getByRole('tab', { name: 'Dansk' }).click();
  await page.getByLabel('Description (DA)').fill(restoreProjectDa);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/admin\/projects$/);
  const createdRow = page.locator('[data-testid="project-row"]', {
    hasText: restoreProjectName,
  });
  const editHref = await createdRow
    .getByRole('link', { name: `Edit ${restoreProjectName}` })
    .getAttribute('href');
  const projectId = editHref?.match(/\/(\d+)$/)?.[1];
  expect(projectId).toBeTruthy();

  await page.goto('/admin/projects');
  const rowToDelete = page.locator('[data-testid="project-row"]', {
    hasText: restoreProjectName,
  });
  await rowToDelete
    .getByRole('button', { name: `Delete ${restoreProjectName}` })
    .click();
  await rowToDelete
    .getByRole('button', { name: `Confirm delete ${restoreProjectName}` })
    .click();
  await expect(
    page.locator('[data-testid="project-row"]', {
      hasText: restoreProjectName,
    }),
  ).toHaveCount(0);

  await page.goto(`/admin/revisions?entityType=project&entityId=${projectId}`);
  const deleteRevision = page.locator('[data-testid="revision-row"]').first();
  await expect(deleteRevision).toContainText(`project #${projectId}`);
  await expect(deleteRevision).toContainText('delete');
  await deleteRevision.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('.admin-success')).toContainText(
    'Revision restored.',
  );

  await page.goto('/');
  const card = page.locator('#projects article', {
    hasText: restoreProjectName,
  });
  await expect(card).toContainText(restoreProjectEn);
  await expect(card.locator(`a[href="${restoreProjectUrl}"]`)).toHaveCount(1);
  await page.goto('/da');
  await expect(
    page.locator('#projects article', { hasText: restoreProjectName }),
  ).toContainText(restoreProjectDa);
  const me = await (await request.get('/me')).json();
  expect(
    me.projects.find(
      (project: { name: string }) => project.name === restoreProjectName,
    ),
  ).toEqual({
    name: restoreProjectName,
    url: restoreProjectUrl,
    description: restoreProjectEn,
  });

  await page.goto('/admin/projects');
  const restoredRow = page.locator('[data-testid="project-row"]', {
    hasText: restoreProjectName,
  });
  await restoredRow
    .getByRole('button', { name: `Delete ${restoreProjectName}` })
    .click();
  await restoredRow
    .getByRole('button', { name: `Confirm delete ${restoreProjectName}` })
    .click();
  await expect(
    page.locator('[data-testid="project-row"]', {
      hasText: restoreProjectName,
    }),
  ).toHaveCount(0);
});

test('revisions: newest-first list, entity filter, invalid filters, and mobile layout', async ({
  browser,
}) => {
  const page = await openAdminPage(browser);
  await page.goto('/admin/revisions');
  await expect(
    page.getByRole('heading', { name: 'Revisions', level: 1 }),
  ).toBeVisible();
  const rows = page.locator('[data-testid="revision-row"]');
  await expect(rows.first()).toBeVisible();
  const ids = await rows.evaluateAll((elements) =>
    elements.map((element) => Number(element.getAttribute('data-revision-id'))),
  );
  expect(ids.length).toBeGreaterThan(1);
  expect(ids).toEqual([...ids].sort((a, b) => b - a));

  await page.getByLabel('Entity type').selectOption('profile');
  await page.getByLabel('Entity ID').fill('1');
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page).toHaveURL(/entityType=profile/);
  await expect(page).toHaveURL(/entityId=1/);
  const filteredRows = page.locator('[data-testid="revision-row"]');
  await expect(filteredRows.first()).toContainText('profile #1');
  const entities = await filteredRows
    .locator('td:nth-child(2)')
    .allInnerTexts();
  expect(entities.map((text) => text.trim())).toEqual(
    entities.map(() => 'profile #1'),
  );

  await page.goto('/admin/revisions?entityType=bogus&entityId=abc&limit=0');
  await expect(
    page.getByRole('heading', { name: 'Revisions', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('.admin-error')).toContainText(
    'Unknown entity type',
  );
  await expect(page.locator('.admin-error')).toContainText(
    'Entity ID must be a positive number.',
  );

  const mobile = await openAdminPage(browser, {
    viewport: { width: 390, height: 844 },
  });
  await mobile.goto('/admin/revisions');
  await expect(
    mobile.getByRole('heading', { name: 'Revisions', level: 1 }),
  ).toBeVisible();
  await expect(
    mobile.locator('[data-testid="revision-row"]').first(),
  ).toBeVisible();
  await expectNoHorizontalScroll(mobile);
  const sizes = await mobile
    .locator('input:not([type="hidden"]), select, textarea')
    .evaluateAll((elements) =>
      elements.map((element) => parseFloat(getComputedStyle(element).fontSize)),
    );
  for (const size of sizes) {
    expect(size).toBeGreaterThanOrEqual(16);
  }
});
