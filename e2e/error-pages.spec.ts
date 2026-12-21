import { expect, test } from '@playwright/test';

const cases = [
  {
    path: '/does-not-exist',
    lang: 'en',
    title: 'Page not found',
    documentTitle: 'Page not found | johansen.foo',
    description: 'The page you are looking for does not exist or has moved.',
    home: '/',
    langHref: '/da',
  },
  {
    path: '/da/does-not-exist',
    lang: 'da',
    title: 'Siden blev ikke fundet',
    documentTitle: 'Siden blev ikke fundet | johansen.foo',
    description: 'Siden, du leder efter, findes ikke eller er flyttet.',
    home: '/da',
    langHref: '/',
  },
];

for (const item of cases) {
  test(`localized 404 for ${item.path}`, async ({ page, request }) => {
    const response = await page.goto(item.path);
    expect(response?.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('lang', item.lang);

    // Assert the localized document metadata from the server response, which
    // is what crawlers read. The client-side metadata boundary reverts the
    // not-found title after hydration, so this checks the emitted HTML.
    const html = await request.get(item.path).then((res) => res.text());
    expect(html).toMatch(
      new RegExp(`<title>${item.title} \\| johansen\\.foo</title>`),
    );
    expect(html).toContain(`content="${item.description}"`);

    await expect(page).toHaveTitle(item.documentTitle);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      item.description,
    );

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
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 740 });
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        scrollWidth,
        `no horizontal overflow at ${width}px`,
      ).toBeLessThanOrEqual(innerWidth);
    }

    await page.getByTestId('status-home-link').click();
    await expect(page).toHaveURL(item.home === '/' ? /\/$/ : /\/da$/);
    await expect(page).not.toHaveTitle(item.documentTitle);
  });
}
