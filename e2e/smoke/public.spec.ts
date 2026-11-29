import { expect, test } from '@playwright/test';

test('public reporting story, privacy notice and FAQ open without browser errors', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /make public issues/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /start a report/i })).toHaveAttribute('href', '/register');
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('region', { name: 'Storage notice' })).toHaveCount(0);

  await page.getByRole('link', { name: /privacy/i }).first().click();
  await expect(page.getByRole('heading', { name: /your information, handled with care/i })).toBeVisible();
  await page.getByRole('link', { name: /frequently asked questions/i }).click();
  await expect(page.getByRole('heading', { name: /frequently asked questions/i })).toBeVisible();
  await expect(page.locator('.faq-list details').first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('citizen registration form exposes required fields and password requirements', async ({ page }) => {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: /create an account/i })).toBeVisible();
  await expect(page.getByLabel(/full name/i)).toHaveAttribute('required', '');
  await expect(page.getByLabel(/email address/i)).toHaveAttribute('required', '');
  await expect(page.getByText(/at least 12 characters/i)).toBeVisible();
});
