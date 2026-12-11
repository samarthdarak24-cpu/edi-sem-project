import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import type { Server } from 'node:http';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * U-03 / U-04 evidence: farmer add-listing + fair-price card, and the buyer
 * search -> RFQ -> quote/proposal -> pay -> confirm-delivery chain.
 *
 * Truth notes:
 *  - The farmer "Add Produce" form writes to the real Express endpoint
 *    POST /api/farmer/produce. The FairPriceCard reads the real ML service
 *    through /ml/price/fair and /ml/ml/forecast (via nginx).
 *  - The buyer marketplace's "Request Quote" / "Place Order" buttons are
 *    toast-only demo actions in this checkout; the recording shows that and
 *    then uses the real RFQ/procurement UI (POST /api/buyer/requirements,
 *    match, proposal, accept) for the actual transaction.
 *  - Pay Now and Confirm Delivery are real buttons on the order detail page.
 *    The intermediate SHIPPED transition has no seller UI in this checkout,
 *    so it is applied through the real Express API from the browser session.
 */
const PORT = Number(process.env.E2E_TRADE_PORT ?? 4176);
const APP = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const VIDEO = path.resolve('reports/videos/u03-u04-farmer-buyer-flow.webm');
const SHOTS = path.resolve('reports/screenshots');
let server: Server | undefined;

test.beforeAll(async () => { server = await startEvidenceServer(PORT); });
test.afterAll(async () => { await stopEvidenceServer(server); });

test.use({ baseURL: APP });

async function login(page: Page, email: string, expectedZone: string) {
  await page.goto('/login');
  await page.getByPlaceholder('Mobile Number or Email').fill(email);
  await page.getByPlaceholder('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${expectedZone}/dashboard`), { timeout: 30_000 });
}

test('U-03/U-04 farmer listing, fair price, buyer RFQ, escrow and delivery', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: path.resolve('reports/videos'), size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  // ----------------------------------------------------------- U-03 farmer
  await test.step('Farmer adds produce and sees the live fair-price card', async () => {
    await login(page, 'farmer@demo.com', 'farmer');
    await page.goto('/farmer/produce');
    await expect(page.getByRole('button', { name: /Add Produce/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /Add Produce/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Add Produce' })).toBeVisible();
    const modal = page.getByRole('heading', { name: 'Add Produce' }).locator('xpath=../..');

    await modal.getByPlaceholder('e.g. Nashik').fill('Nashik');
    await modal.getByPlaceholder('2500').fill('600');
    await modal.getByPlaceholder('2800').fill('2900');

    await expect(page.getByText('Fair price · Tomato')).toBeVisible();
    await expect(page.getByText(/4-week forecast/)).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'u03-fair-price-card.png') });

    const draft = page.waitForResponse(
      (r) => r.url().includes('/api/farmer/produce') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save Draft' }).click();
    const draftRes = await draft;
    expect(draftRes.status()).toBe(201);
    console.log('[U-03] draft saved:', (await draftRes.json()).data?.status);

    await page.getByRole('button', { name: /Add Produce/ }).first().click();
    const modal2 = page.getByRole('heading', { name: 'Add Produce' }).locator('xpath=../..');
    await modal2.getByPlaceholder('e.g. Nashik').fill('Nashik');
    await modal2.getByPlaceholder('2500').fill('600');
    await modal2.getByPlaceholder('2800').fill('2900');
    const published = page.waitForResponse(
      (r) => r.url().includes('/api/farmer/produce') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Publish Produce' }).click();
    const publishRes = await published;
    expect(publishRes.status()).toBe(201);
    console.log('[U-03] published:', (await publishRes.json()).data?.status);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(SHOTS, 'u03-produce-listing.png') });
  });

  // ----------------------------------------------------------- U-04 buyer
  let orderId = '';
  let orderNumber = '';

  await test.step('Buyer searches the marketplace (demo-data action)', async () => {
    await page.evaluate(() => {
      localStorage.removeItem('kisanexus_token');
      localStorage.removeItem('kisanexus_user');
      localStorage.removeItem('kn_role');
    });
    await login(page, 'buyer@demo.com', 'buyer');
    await page.goto('/buyer/marketplace');
    await page.getByPlaceholder(/Search crops/).first().fill('Tomato');
    await expect(page.getByText(/Tomato/).first()).toBeVisible();
    // The marketplace's quote/order buttons are toast-only in this checkout.
    const quoteButton = page.locator('button[title*="Request quote"], button:has-text("Request Quote")').first();
    if (await quoteButton.count()) await quoteButton.click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(SHOTS, 'u04-buyer-marketplace-search.png') });
  });

  await test.step('Real RFQ, supplier match, proposal and accepted order', async () => {
    await page.goto('/buyer/requirements');
    await expect(page.getByRole('button', { name: /New Requirement/ })).toBeVisible();
    await page.getByRole('button', { name: /New Requirement/ }).click();
    await expect(page.getByRole('heading', { name: 'New Procurement Requirement' })).toBeVisible();

    await page.locator('label:has-text("Crop *") select').first().selectOption('Tomato');
    await page.locator('label:has-text("Quantity *") input').first().fill('50');
    await page.locator('label:has-text("Budget from") input').first().fill('30');
    await page.locator('label:has-text("Budget to") input').first().fill('40');

    const rfqResponse = page.waitForResponse(
      (r) => r.url().includes('/api/buyer/requirements') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /Publish & Find Suppliers/ }).click();
    const rfq = await rfqResponse;
    expect(rfq.status()).toBeLessThan(400);
    await expect(page.getByText(/published/i).first()).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'u04-buyer-rfq-created.png') });

    await page.getByRole('button', { name: /View matches/ }).first().click();
    await expect(page.getByText(/% match/).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Why matched?' }).first().click();
    await page.screenshot({ path: path.join(SHOTS, 'u04-buyer-supplier-matches.png') });

    await page.getByRole('button', { name: /Build procurement proposal/ }).click();
    await expect(page.getByRole('button', { name: 'Accept & Reserve' })).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'u04-buyer-quote-proposal.png') });

    const acceptResponse = page.waitForResponse(
      (r) => r.url().includes('/api/buyer/proposals/') && r.url().includes('/accept'),
    );
    await page.getByRole('button', { name: 'Accept & Reserve' }).first().click();
    const accepted = await acceptResponse;
    expect(accepted.ok()).toBeTruthy();
    const body = await accepted.json();
    orderId = body?.data?.order?.id ?? '';
    orderNumber = body?.data?.order?.orderNumber ?? '';
    expect(orderId).toBeTruthy();
    console.log('[U-04] accepted proposal -> order', orderNumber, orderId);
  });

  await test.step('Buyer pays in escrow and confirms delivery through the order UI', async () => {
    await page.goto(`/buyer/orders/${orderId}`);
    await expect(page.getByTestId('order-detail-pay')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('order-detail-pay').click();
    await expect(page.getByText(/Payment captured in the sandbox gateway/)).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'u04-escrow-funded.png') });

    // No seller-facing UI advances an order to SHIPPED in this checkout; use
    // the real API from this authenticated browser session.
    const shipped = await page.evaluate(async (id) => {
      const token = localStorage.getItem('kisanexus_token');
      const res = await fetch(`/api/orders/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'SHIPPED' }),
      });
      return { ok: res.ok, status: res.status };
    }, orderId);
    expect(shipped.ok, `status PATCH failed: ${JSON.stringify(shipped)}`).toBeTruthy();

    await page.reload();
    await expect(page.getByTestId('order-detail-confirm-delivery')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('order-detail-confirm-delivery').click();
    await expect(page.getByText(/Delivery confirmed/)).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, 'u04-delivery-confirmed.png') });

    const ledger = await page.evaluate(async () => {
      const res = await fetch('/api/blockchain/verify');
      return res.json();
    });
    console.log('[U-04] ledger verify:', JSON.stringify(ledger));
    expect(ledger.valid).toBe(true);
  });

  const video = page.video();
  await context.close();
  if (video) await video.saveAs(VIDEO);
});
