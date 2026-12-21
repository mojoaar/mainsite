import { expect, test } from '@playwright/test';

const locales = [
  { path: '/', lang: 'en', localePath: '/' },
  { path: '/da', lang: 'da', localePath: '/da' },
] as const;

test.describe('SEO', () => {
  for (const { path, lang, localePath } of locales) {
    test(`${path} exposes canonical, hreflang, description, and JSON-LD`, async ({
      page,
      request,
    }) => {
      const baseURL = test.info().project.use.baseURL as string;
      const base = baseURL.replace(/\/+$/, '');
      const canonical = `${base}${localePath === '/' ? '/' : localePath}`;
      const expectedImage = `${base}${
        localePath === '/' ? '/opengraph-image' : '/da/opengraph-image'
      }`;
      const normalize = (url: string | null) => url?.replace(/\/+$/, '');

      await page.goto(path);

      const canonicalHref = await page
        .locator('link[rel="canonical"]')
        .getAttribute('href');
      expect(normalize(canonicalHref)).toBe(normalize(canonical));
      for (const [hreflang, expected] of [
        ['en', `${base}/`],
        ['da', `${base}/da`],
        ['x-default', `${base}/`],
      ] as const) {
        const href = await page
          .locator(`link[rel="alternate"][hreflang="${hreflang}"]`)
          .getAttribute('href');
        expect(normalize(href)).toBe(normalize(expected));
      }

      const description = await page
        .locator('meta[name="description"]')
        .getAttribute('content');
      expect(description?.trim()).toBeTruthy();

      const ogImage = await page
        .locator('meta[property="og:image"]')
        .getAttribute('content');
      const twitterImage = await page
        .locator('meta[name="twitter:image"]')
        .getAttribute('content');
      expect(ogImage).toBe(expectedImage);
      expect(twitterImage).toBe(expectedImage);
      await expect(
        page.locator('meta[property="og:image:alt"]'),
      ).toHaveAttribute('content', await page.title());
      for (const imageUrl of [ogImage, twitterImage]) {
        const res = await request.get(imageUrl as string);
        expect(res.status()).toBe(200);
        expect(res.headers()['content-type']).toContain('image/png');
        expect((await res.body()).byteLength).toBeGreaterThan(1000);
      }

      const scripts = await page
        .locator('script[type="application/ld+json"]')
        .allTextContents();
      const parsed = scripts.map(
        (text) => JSON.parse(text) as Record<string, unknown>,
      );
      const person = parsed.find((entry) => entry['@type'] === 'Person');
      const website = parsed.find((entry) => entry['@type'] === 'WebSite');
      expect(person).toBeTruthy();
      expect(website).toBeTruthy();
      expect(person?.name).toBeTruthy();
      expect(person?.sameAs).toHaveLength(4);
      expect(person?.knowsAbout).toHaveLength(36);
      expect(website?.inLanguage).toBe(lang);
      expect(website?.url).toBe(canonical);
    });
  }

  test('OG image routes return PNG images', async ({ request }) => {
    for (const imagePath of ['/opengraph-image', '/da/opengraph-image']) {
      const res = await request.get(imagePath);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('image/png');
      expect((await res.body()).byteLength).toBeGreaterThan(1000);
    }
  });

  test('sitemap and robots expose localized public routes', async ({
    request,
  }) => {
    const baseURL = test.info().project.use.baseURL as string;
    const base = baseURL.replace(/\/+$/, '');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(sitemapRes.headers()['content-type']).toContain('xml');
    const sitemap = await sitemapRes.text();
    expect(sitemap).toContain(`<loc>${base}/</loc>`);
    expect(sitemap).toContain(`<loc>${base}/da</loc>`);
    for (const hreflang of ['en', 'da', 'x-default']) {
      expect(sitemap).toContain(`hreflang="${hreflang}"`);
    }
    expect(sitemap).toContain('<lastmod>');

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(robotsRes.headers()['content-type']).toContain('text/plain');
    const robots = await robotsRes.text();
    expect(robots).toContain('User-Agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Disallow: /api');
    expect(robots).not.toContain('Disallow: /preview');
    expect(robots).toContain(`Sitemap: ${base}/sitemap.xml`);
  });

  test('unknown paths return 404', async ({ request }) => {
    for (const unknownPath of [
      '/does-not-exist',
      '/da/does-not-exist',
      '/preview/original',
    ]) {
      const res = await request.get(unknownPath);
      expect(res.status()).toBe(404);
    }
  });
});
