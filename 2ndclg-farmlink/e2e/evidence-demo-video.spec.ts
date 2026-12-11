import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import type { Server } from 'node:http';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * Z-03 evidence: a slow, readable ~3-5 minute browser walkthrough.
 *
 * Covered in order: registration form -> multilingual Saathi widget -> farmer
 * voice/add-produce -> live fair-price card -> published listing -> buyer
 * search/RFQ -> supplier match + proposal -> accepted order -> sandbox payment
 * into escrow -> SHIPPED (API, no seller UI) -> buyer confirms delivery ->
 * ledger verify -> FPO dashboard (inventory/analytics/logistics).
 *
 * All mutations hit the local Express API via the real UI (except the one
 * SHIPPED transition and the ledger verify call, which are explicit API calls
 * from the same authenticated browser session). The recording has no audio;
 * captions are documented in DEMO-SCRIPT.md.
 */
const PORT = Number(process.env.E2E_DEMO_PORT ?? 4178);
const APP = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const VIDEO = path.resolve('reports/videos/z03-full-demo.webm');
const START = Date.now();
let server: Server | undefined;

test.beforeAll(async () => { server = await startEvidenceServer(PORT); });
test.afterAll(async () => { await stopEvidenceServer(server); });

test.use({ baseURL: APP });

const beat = (page: Page, ms = 2200) => page.waitForTimeout(ms);

async function signIn(page: Page, email: string, zone: string) {
  await page.evaluate(() => {
    localStorage.removeItem('kisanexus_token');
    localStorage.removeItem('kisanexus_user');
    localStorage.removeItem('kn_role');
  });
  await page.goto('/login');
  await page.getByPlaceholder('Mobile Number or Email').fill(email);
  await page.getByPlaceholder('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${zone}/dashboard`), { timeout: 30_000 });
  await beat(page, 1500);
}

test('Z-03 full platform walkthrough (~3-5 minutes)', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: path.resolve('reports/videos'), size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  // 1. Register -------------------------------------------------------------
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: /Create your account/ })).toBeVisible();
  await beat(page, 3000);
  await beat(page, 2000);

  // 2. Voice assistant ------------------------------------------------------
  await page.evaluate(() => localStorage.setItem('kn_lang', 'hi'));
  await page.goto('/');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByText(/Hindi\/Marathi\/English/)).toBeVisible();
  const voiceReply = page.waitForResponse(
    (r) => r.url().includes('/api/assistant/') && r.request().method() === 'POST',
  );
  await page.getByPlaceholder('Ask about crops, prices, orders...').fill('आज टमाटर का भाव क्या है?');
  await page.getByPlaceholder('Ask about crops, prices, orders...').press('Enter');
  await voiceReply;
  await beat(page, 3500);
  await page.locator('button[title="Close"]').click();

  // 3. Farmer list + fair price ---------------------------------------------
  await signIn(page, 'farmer@demo.com', 'farmer');
  await page.goto('/farmer/produce');
  await expect(page.getByRole('button', { name: /Add Produce/ }).first()).toBeVisible();
  await beat(page);
  await page.getByRole('button', { name: /Add Produce/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Add Produce' })).toBeVisible();
  const modal = page.getByRole('heading', { name: 'Add Produce' }).locator('xpath=../..');
  await modal.getByRole('combobox').first().selectOption('Tomato');
  await modal.getByPlaceholder('e.g. Nashik').fill('Nashik');
  await modal.getByPlaceholder('2500').fill('800');
  await modal.getByPlaceholder('2800').fill('2900');
  await beat(page);
  await expect(page.getByText('Fair price · Tomato')).toBeVisible();
  await expect(page.getByText(/4-week forecast/)).toBeVisible({ timeout: 30_000 });
  await beat(page, 4000);
  const published = page.waitForResponse(
    (r) => r.url().includes('/api/farmer/produce') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Publish Produce' }).click();
  const publishRes = await published;
  expect(publishRes.status()).toBe(201);
  await beat(page, 2500);

  // 4. Buyer search + real RFQ ----------------------------------------------
  await signIn(page, 'buyer@demo.com', 'buyer');
  await page.goto('/buyer/marketplace');
  await page.getByPlaceholder(/Search crops/).first().fill('Tomato');
  await beat(page, 3000);
  await page.goto('/buyer/requirements');
  await page.getByRole('button', { name: /New Requirement/ }).click();
  await page.locator('label:has-text("Crop *") select').first().selectOption('Tomato');
  await page.locator('label:has-text("Quantity *") input').first().fill('20');
  await page.locator('label:has-text("Budget from") input').first().fill('20');
  await page.locator('label:has-text("Budget to") input').first().fill('40');
  await beat(page, 2000);
  const rfqRes = page.waitForResponse(
    (r) => r.url().includes('/api/buyer/requirements') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: /Publish & Find Suppliers/ }).click();
  await rfqRes;
  await beat(page, 3000);
  await page.getByRole('button', { name: /View matches/ }).first().click();
  await expect(page.getByText(/% match/).first()).toBeVisible({ timeout: 30_000 });
  await beat(page, 3500);
  await page.getByRole('button', { name: /Build procurement proposal/ }).click();
  await expect(page.getByRole('button', { name: 'Accept & Reserve' })).toBeVisible({ timeout: 30_000 });
  await beat(page, 3000);

  let orderId = '';
  const acceptRes = page.waitForResponse(
    (r) => r.url().includes('/api/buyer/proposals/') && r.url().includes('/accept'),
  );
  await page.getByRole('button', { name: 'Accept & Reserve' }).first().click();
  const accepted = await (await acceptRes).json();
  orderId = accepted?.data?.order?.id ?? '';
  expect(orderId, 'proposal acceptance must create an order').toBeTruthy();
  await beat(page, 3000);

  // 5. Escrow + delivery ----------------------------------------------------
  await page.goto(`/buyer/orders/${orderId}`);
  await expect(page.getByTestId('order-detail-pay')).toBeVisible({ timeout: 30_000 });
  await beat(page);
  await page.getByTestId('order-detail-pay').click();
  await expect(page.getByText(/Payment captured in the sandbox gateway/)).toBeVisible({ timeout: 30_000 });
  await beat(page, 3500);

  const shipped = await page.evaluate(async (id) => {
    const token = localStorage.getItem('kisanexus_token');
    const res = await fetch(`/api/orders/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    return res.ok;
  }, orderId);
  expect(shipped).toBeTruthy();
  await page.reload();
  await page.getByTestId('order-detail-confirm-delivery').click();
  await expect(page.getByText(/Delivery confirmed/)).toBeVisible({ timeout: 30_000 });
  await beat(page, 4000);

  // 6. Ledger verify --------------------------------------------------------
  const ledger = await page.evaluate(async () => (await fetch('/api/blockchain/verify')).json());
  expect(ledger.valid).toBe(true);
  console.log('[Z-03] ledger valid =', ledger.valid);
  await signIn(page, 'admin@demo.com', 'admin');
  await page.goto('/admin/blockchain');
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await beat(page, 4000);

  // 7. FPO dashboard --------------------------------------------------------
  await signIn(page, 'fpo@demo.com', 'fpo');
  await page.goto('/fpo/dashboard');
  await beat(page, 3500);
  for (const route of ['/fpo/inventory', '/fpo/analytics', '/fpo/logistics']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await beat(page, 3200);
  }

  // Pad to a comfortable 3-5 minute runtime without inventing any content.
  const elapsed = Math.round((Date.now() - START) / 1000);
  if (elapsed < 195) await page.waitForTimeout((195 - elapsed) * 1000);
  console.log('[Z-03] recording wall time (s):', Math.round((Date.now() - START) / 1000));

  const video = page.video();
  await context.close();
  if (video) await video.saveAs(VIDEO);
});
