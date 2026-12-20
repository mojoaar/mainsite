import { expect, test } from '@playwright/test';

const directions = ['original', 'editorial', 'console'] as const;

for (const direction of directions) {
  test.describe(`preview ${direction}`, () => {
    test('renders English content with noindex and live data', async ({
      page,
    }) => {
      const response = await page.goto(`/preview/${direction}`);
      expect(response?.status()).toBe(200);
      expect(response?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        /noindex/i,
      );
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.locator('h1')).toHaveCount(1);

      for (const id of ['home', 'projects', 'about', 'experience', 'skills']) {
        await expect(page.locator(`#${id}`)).toBeVisible();
      }

      const projects = page.locator('#projects article');
      await expect(projects).toHaveCount(9);
      const privateProject = projects.filter({ hasText: 'homelab' });
      await expect(privateProject).toHaveCount(1);
      await expect(privateProject).toContainText(/private/i);
      await expect(privateProject.locator('a[href]')).toHaveCount(0);

      await expect(page.getByTestId('experience-row')).toHaveCount(8);
      await expect(page.locator('#skills li')).toHaveCount(30);
    });

    test('renders Danish content when ?lang=da', async ({ page }) => {
      const response = await page.goto(`/preview/${direction}?lang=da`);
      expect(response?.status()).toBe(200);
      await expect(page.locator('html')).toHaveAttribute('lang', 'da');
      await expect(page.locator('body')).toContainText('enterprise IT-leder');
      await expect(page.locator('body')).toContainText(
        'Bygger og driver kompleks infrastruktur',
      );
      await expect(page.locator('#about')).toContainText('To årtier i IT');
      await expect(page.locator('h1')).toHaveCount(1);
    });

    test('has no horizontal overflow at 360px', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(`/preview/${direction}`);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    });

    test('language link switches to ?lang=da and back', async ({ page }) => {
      await page.goto(`/preview/${direction}`);
      await page.getByTestId('language-link').click();
      await page.waitForURL(`**/preview/${direction}?lang=da`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'da');
      await page.getByTestId('language-link').click();
      await page.waitForURL(`**/preview/${direction}`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByTestId('footer-me')).toHaveAttribute(
        'href',
        '/me',
      );
    });
  });
}

test('invalid preview direction returns 404', async ({ request }) => {
  const response = await request.get('/preview/nope');
  expect(response.status()).toBe(404);
});

test('theme toggle works on every preview and persists after reload', async ({
  page,
}) => {
  for (const direction of directions) {
    await page.goto(`/preview/${direction}`);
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
  }
});
