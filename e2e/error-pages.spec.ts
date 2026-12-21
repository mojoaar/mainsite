import { expect, test } from '@playwright/test';

const cases = [
  {
    path: '/does-not-exist',
    lang: 'en',
    title: 'Page not found',
    home: '/',
    langHref: '/da',
  },
  {
    path: '/da/does-not-exist',
    lang: 'da',
    title: 'Siden blev ikke fundet',
    home: '/da',
    langHref: '/',
  },
];

for (const item of cases) {
  test(`localized 404 for ${item.path}`, async ({ page }) => {
    const response = await page.goto(item.path);
    expect(response?.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', item.lang);
    await expect(page.getByTestId('status-screen')).toHaveAttribute(
      'data-status',
      'not-found',
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      item.title,
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      /noindex/i,
    );
    await expect(page.getByTestId('status-home-link')).toHaveAttribute(
      'href',
      item.home,
    );
    await expect(page.getByTestId('status-language-link')).toHaveAttribute(
      'href',
      item.langHref,
    );
    await page.setViewportSize({ width: 320, height: 740 });
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
}
