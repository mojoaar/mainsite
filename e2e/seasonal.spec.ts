import { expect, test } from '@playwright/test';

test('shows snow in December and toggles it off with persistence', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00') });
  await page.goto('/');

  const toggle = page.getByRole('button', {
    name: 'Turn December effects off',
  });
  await expect(toggle).toBeVisible({ timeout: 10_000 });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.locator('canvas.seasonal-fx[data-effect="snow"]'),
  ).toBeVisible({ timeout: 10_000 });

  await toggle.click();
  await expect(page.locator('canvas.seasonal-fx')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Turn December effects on' }),
  ).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Turn December effects on' }),
  ).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.locator('canvas.seasonal-fx')).toHaveCount(0);

  await page.getByRole('button', { name: 'Turn December effects on' }).click();
  await expect(
    page.locator('canvas.seasonal-fx[data-effect="snow"]'),
  ).toBeVisible({ timeout: 10_000 });
});

test('shows fireworks on December 31', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T12:00:00') });
  await page.goto('/');

  await expect(
    page.locator('canvas.seasonal-fx[data-effect="fireworks"]'),
  ).toBeVisible({ timeout: 10_000 });
  await expect(
    page.getByRole('button', { name: 'Turn December effects off' }),
  ).toBeVisible();
});

test('shows no effect outside December', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-15T12:00:00') });
  await page.goto('/');

  await page.waitForTimeout(1000);
  await expect(page.locator('canvas.seasonal-fx')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /December effects/ }),
  ).toHaveCount(0);
});

test('skips the effect when reduced motion is preferred', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-12-15T12:00:00') });
  await page.goto('/');

  await page.waitForTimeout(500);
  await expect(page.locator('canvas.seasonal-fx')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: /December effects/ }),
  ).toHaveCount(0);
});

test('uses Danish labels on the Danish page', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-15T12:00:00') });
  await page.goto('/da');

  await expect(
    page.getByRole('button', { name: 'Slå decembereffekter fra' }),
  ).toBeVisible({ timeout: 10_000 });
});
