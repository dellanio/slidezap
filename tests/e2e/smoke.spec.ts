import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the site and the API answer from the same origin', async ({ page, request }) => {
  const config = await request.get('/api/config');
  expect(config.status()).toBe(200);
  expect(await config.json()).toEqual({
    signupMode: 'invite',
    signupCheck: null,
    roomsOpen: true,
    uploadsOpen: true,
  });

  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  expect(errors).toEqual([]);
});

test('room and panel routes load the app shell with private headers', async ({ page }) => {
  for (const path of ['/j/K7QM', '/screen/K7QM', '/remote/K7QM', '/app']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    const headers = response?.headers() ?? {};
    expect(headers['x-robots-tag'], path).toContain('noindex');
    expect(headers['referrer-policy'], path).toBe('no-referrer');
    expect(headers['content-security-policy'], path).not.toMatch(/script-src[^;]*unsafe-inline/);
    if (path !== '/app') expect(headers['content-security-policy']).not.toContain('googleapis');
  }
});

test('an unknown address answers 404 with the page of the site', async ({ page }) => {
  const response = await page.goto('/nao-existe');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
