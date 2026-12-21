import { expect, test } from '@playwright/test';

const pages = ['/', '/da', '/docs', '/admin/login'] as const;
const permissionsPolicy =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

function nonceFromCsp(csp: string): string {
  const match = /'nonce-([^']+)'/.exec(csp);
  expect(match).not.toBeNull();
  return match![1];
}

for (const path of pages) {
  test(`${path} sends nonce CSP and Permissions-Policy without violations`, async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on('console', (message) => {
      const text = message.text();
      if (
        message.type() === 'error' &&
        (text.includes('Content Security Policy') ||
          text.includes('Refused to'))
      ) {
        violations.push(text);
      }
    });

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).toMatch(/'nonce-[^']+'/);
    const scriptSrc = csp
      .split(';')
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith('script-src '));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(response?.headers()['permissions-policy']).toBe(permissionsPolicy);

    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      /^(light|dark)$/,
    );
    await page.waitForLoadState('load');
    expect(violations).toEqual([]);

    if (path === '/' || path === '/da') {
      const nonce = nonceFromCsp(csp);
      const jsonLdNonces = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((scripts) =>
          scripts.map((s) => s.nonce || s.getAttribute('nonce')),
        );
      expect(jsonLdNonces.length).toBeGreaterThan(0);
      for (const scriptNonce of jsonLdNonces) {
        expect(scriptNonce).toBe(nonce);
      }
    }
  });
}
