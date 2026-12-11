import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * U-10 / U-11 evidence.
 *
 * U-10 asks for a 4-week forecast chart with an interval band. The chart is
 * drawn by FairPriceCard as inline SVG from POST /ml/forecast, which returns
 * price_pred plus price_low/price_high; the shaded polygon is the band. The
 * card is mounted on the farmer Produce page.
 *
 * U-11 asks for gender-sensitive onboarding. /register carries an optional
 * gender select (including "Prefer not to say") and a separate, optional
 * SHG / women-farmer tag that is never bundled with required fields.
 */
const PORT = Number(process.env.E2E_SHOTS_PORT ?? 4178);
const APP = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const SHOTS = path.resolve('reports/screenshots');
let server: Server | undefined;

test.beforeAll(async () => { server = await startEvidenceServer(PORT); });
test.afterAll(async () => { await stopEvidenceServer(server); });

test.use({ baseURL: APP });

fs.mkdirSync(SHOTS, { recursive: true });

async function signIn(page: Page, email: string, zone: string) {
  await page.goto('/login');
  await page.getByPlaceholder('Mobile Number or Email').fill(email);
  await page.getByPlaceholder('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${zone}/dashboard`), { timeout: 30_000 });
}

test('U-10 four-week forecast chart with interval band', async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await signIn(page, 'farmer@demo.com', 'farmer');
  await page.goto('/farmer/produce');
  await page.waitForLoadState('networkidle').catch(() => undefined);

  // FairPriceCard lives inside the "Add Produce" modal, so open it first.
  await page.getByRole('button', { name: /Add Produce/i }).first().click();

  const chart = page.locator('svg[aria-label*="price forecast"]').first();
  await expect(chart).toBeVisible({ timeout: 40_000 });

  // The band is the polygon sibling of the prediction polyline. Assert both
  // exist so the screenshot cannot pass on a bare line with no interval.
  const band = chart.locator('polygon').first();
  await expect(band).toBeVisible();
  const points = await band.getAttribute('points');
  expect(points && points.split(' ').length).toBeGreaterThanOrEqual(8);

  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(SHOTS, 'u10-forecast-band.png'), fullPage: true });
  console.log('[screenshot] /farmer/produce -> reports/screenshots/u10-forecast-band.png');
});

test('U-11 gender-sensitive onboarding fields', async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await page.goto('/register');
  // The page is a lazy chunk and renders a loading splash first; wait for the
  // form itself, not just network idle, or every assertion below races it.
  await page.getByPlaceholder('Enter your full name').waitFor({ timeout: 45_000 });
  await page.waitForTimeout(1500);

  // The SHG / women-farmer tag is only offered to the farmer role (the default
  // here). Match the wrapping <label> rather than a text node, because the
  // sentence is split across lines in JSX.
  await page.getByRole('button', { name: 'Farmer', exact: true }).first().click().catch(() => undefined);

  const gender = page.locator('select').filter({ hasText: 'Prefer not to say' }).first();
  await expect(gender).toBeVisible({ timeout: 20_000 });

  const shg = page.locator('label', { hasText: /SHG/i }).first();
  await expect(shg).toBeVisible({ timeout: 20_000 });

  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, 'u11-gender-shg-onboarding.png'), fullPage: true });
  console.log('[screenshot] /register -> reports/screenshots/u11-gender-shg-onboarding.png');
});
