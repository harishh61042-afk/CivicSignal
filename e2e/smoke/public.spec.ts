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

test('public transparency loads live aggregates and displays the small-group suppression state',async({page})=>{
  await page.goto('/transparency');
  const response=await page.waitForResponse(value=>value.url().includes('/analytics/public-transparency'));
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading',{name:'Service transparency'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Not enough reports to publish statistics'})).toBeVisible();
  await expect(page.getByText(/not an official municipal service report/i)).toBeVisible();
});

test('public transparency stays within a narrow mobile viewport',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/transparency');
  await expect(page.getByRole('heading',{name:'Service transparency'})).toBeVisible();
  const hasHorizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
  expect(hasHorizontalOverflow).toBe(false);
});

test('PWA manifest exposes standard install icon sizes',async({page})=>{
  const response=await page.request.get('/manifest.webmanifest');
  expect(response.status()).toBe(200);
  const manifest=await response.json() as {display:string;icons:Array<{src:string;sizes:string;type:string}>};
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.map(icon=>icon.sizes)).toEqual(expect.arrayContaining(['192x192','512x512']));
  for(const icon of manifest.icons.filter(value=>value.type==='image/png')){
    const iconResponse=await page.request.get(icon.src);
    expect(iconResponse.status()).toBe(200);
    expect(iconResponse.headers()['content-type']).toContain('image/png');
  }
});
