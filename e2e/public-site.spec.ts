import { expect, test } from '@playwright/test';
import { calculateAge } from '../src/lib/age';

const locales = [
  { path: '/', lang: 'en', otherPath: '/da', otherLang: 'da' },
  { path: '/da', lang: 'da', otherPath: '/', otherLang: 'en' },
] as const;

for (const { path, lang, otherPath, otherLang } of locales) {
  test.describe(`public site ${path}`, () => {
    test('renders localized content, counts, anchors, and language switch', async ({
      page,
    }) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('body')).toHaveAttribute(
        'data-direction',
        'original',
      );
      await expect(page.locator('h1')).toHaveCount(1);
      for (const id of [
        'home',
        'services',
        'projects',
        'about',
        'experience',
        'skills',
        'contact',
      ]) {
        await expect(page.locator(`#${id}`)).toBeVisible();
        await expect(page.locator(`header nav a[href="#${id}"]`)).toBeVisible();
      }
      await page.locator('header nav a[href="#skills"]').click();
      await expect(page.locator('#skills')).toBeInViewport();

      const projects = page.locator('#projects article');
      await expect(projects).toHaveCount(12);
      await expect(page.locator('#projects a[href]')).toHaveCount(16);
      const echoProject = projects.filter({ hasText: 'echo' });
      await expect(echoProject).toHaveCount(1);
      await expect(
        echoProject.locator('a[href="https://echo.johansen.foo"]'),
      ).toHaveCount(1);
      await expect(
        echoProject.locator('a[href="https://github.com/mojoaar/echo"]'),
      ).toHaveCount(1);
      const mindmatrixProject = projects.filter({ hasText: 'mindmatrix' });
      await expect(mindmatrixProject).toHaveCount(1);
      await expect(
        mindmatrixProject.locator('a[href="https://mindmatrix.johansen.foo"]'),
      ).toHaveCount(1);
      await expect(
        mindmatrixProject.locator(
          'a[href="https://github.com/mojoaar/mindmatrix"]',
        ),
      ).toHaveCount(1);
      const viewLabel = lang === 'en' ? 'View project' : 'Se projekt';
      const repoLabel = lang === 'en' ? 'Repository' : 'Kildekode';
      await expect(echoProject.locator('.or-card__action')).toContainText(
        viewLabel,
      );
      const atlascmdbProject = projects.filter({ hasText: 'atlascmdb' });
      await expect(atlascmdbProject.locator('.or-card__action')).toContainText(
        repoLabel,
      );
      const rtopProject = projects.filter({ hasText: 'rtop' });
      await expect(rtopProject).toHaveCount(1);
      await expect(
        rtopProject.locator('a[href="https://github.com/mojoaar/rtop"]'),
      ).toHaveCount(1);
      await expect(atlascmdbProject.getByTestId('project-stars')).toBeVisible();
      await expect(atlascmdbProject.getByTestId('project-stars')).toContainText(
        '12',
      );
      await expect(rtopProject.getByTestId('project-stars')).toBeVisible();
      await expect(rtopProject.getByTestId('project-stars')).toContainText(
        '21',
      );

      await expect(page.getByTestId('experience-row')).toHaveCount(8);
      await expect(page.locator('#skills li')).toHaveCount(36);

      const expectedAge = calculateAge('1980-08-13', new Date());
      await expect(page.getByTestId('age')).toContainText(String(expectedAge));

      await page.getByTestId('language-link').click();
      await page.waitForURL((url) => url.pathname === otherPath);
      await expect(page.locator('html')).toHaveAttribute('lang', otherLang);
    });
  });
}

for (const width of [360, 390, 768, 1024, 1440]) {
  test(`no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/da']) {
      await page.goto(path);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    }
  });
}

test('theme toggle changes data-theme and persists after reload', async ({
  page,
}) => {
  await page.goto('/');
  const html = page.locator('html');
  const initial = await html.getAttribute('data-theme');
  expect(['light', 'dark']).toContain(initial);
  const next = initial === 'dark' ? 'light' : 'dark';
  await page.getByTestId('theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', next);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('theme')))
    .toBe(next);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', next);
});

test('/ is English despite a Danish Accept-Language and NEXT_LOCALE cookie', async ({
  page,
  context,
}) => {
  const baseURL = test.info().project.use.baseURL as string;
  await context.addCookies([
    { name: 'NEXT_LOCALE', value: 'da', url: baseURL },
  ]);
  await page.setExtraHTTPHeaders({
    'Accept-Language': 'da-DK,da;q=0.9,en;q=0.8',
  });
  const res = await page.goto('/');
  expect(res?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/da');
  await expect(page.locator('html')).toHaveAttribute('lang', 'da');
});

test('uses responsive avatar and semantic experience dates', async ({
  page,
}) => {
  await page.goto('/');
  const avatar = page.locator('.or-avatar-frame img');
  await expect(avatar).toHaveAttribute('sizes', /.+/);
  await expect(avatar).toHaveAttribute('srcset', /.+/);
  await expect(page.locator('#experience time').first()).toBeVisible();
});

test('/me returns the JSON contract with headers', async ({ request }) => {
  const res = await request.get('/me');
  expect(res.status()).toBe(200);
  expect(res.headers()['x-robots-tag']).toBe('noindex');
  expect(res.headers()['cache-control']).toBe('no-store');
  const body = await res.json();
  expect(Object.keys(body)).toEqual([
    'name',
    'handle',
    'location',
    'dob',
    'bio',
    'skills',
    'social',
    'projects',
  ]);
  expect(Object.keys(body.social)).toEqual([
    'bluesky',
    'linkedin',
    'mastodon',
    'github',
  ]);
  expect(body.projects).toHaveLength(12);
  expect(Object.keys(body.projects[0])).toEqual(['name', 'url', 'description']);
  expect(
    body.projects.find((p: { name: string }) => p.name === 'rtop').url,
  ).toBe('https://github.com/mojoaar/rtop');
  expect(body.skills).toHaveLength(36);

  const daRes = await request.get('/me', {
    headers: { 'Accept-Language': 'da-DK,da;q=0.9,en;q=0.8' },
  });
  const daBody = await daRes.json();
  expect(daBody.bio).not.toBe(body.bio);
});
