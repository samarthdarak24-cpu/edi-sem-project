import { expect, test, type Page } from '@playwright/test';

/**
 * End-to-end trade flow against the running stack behind nginx.
 *
 * What this actually covers (stated precisely, so nothing is overclaimed):
 *   1. Real browser login for farmer and buyer, using the shipped Vite UI.
 *   2. Role-guarded dashboards render after login, and the browser holds a
 *      REAL backend JWT (this catches the `access_token` vs `token` bug).
 *   3. The trade itself (listing -> RFQ -> quote -> accept order) is driven
 *      through the real FastAPI endpoints using those same browser JWTs, and
 *      the ledger chain is verified at the end.
 *
 * The Vite UI still calls a legacy `/api/farmer/produce` and `/api/marketplace`
 * surface that the FastAPI backend does not implement; those calls fall back to
 * the bundled offline store. UI-driven listing creation is therefore NOT
 * claimed here (see PROGRESS.md, U-03). Seed demo data first:
 * `docker compose exec backend python -m seed_demo_data`.
 */

const FARMER = process.env.E2E_FARMER_EMAIL ?? 'farmer@demo.com';
const BUYER = process.env.E2E_BUYER_EMAIL ?? 'buyer@demo.com';
const PASSWORD = process.env.E2E_PASSWORD ?? 'password123';
const API_BASE = process.env.E2E_API_BASE_URL ?? 'http://localhost:8080';
const CROP = process.env.E2E_CROP ?? 'Tomato';

async function login(page: Page, email: string, expectedZone: string): Promise<string> {
  await page.goto('/login');
  // Exact placeholders from src/pages/CompleteLoginPage.tsx.
  await page.getByPlaceholder('Mobile Number or Email').fill(email);
  await page.getByPlaceholder('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${expectedZone}/dashboard`), { timeout: 15000 });
  // The dashboard renders into its own layout wrapper, not <main>.
  await expect(page.locator('body')).toContainText(/Namaste|Dashboard|Marketplace|Overview/i);
  // Reuse the browser's real session for the API steps. No extra login means
  // the backend's 5/minute per-IP login limit is never approached.
  const token = await page.evaluate(() => localStorage.getItem('kisanexus_token'));
  expect(token, 'UI must store a usable backend JWT').toBeTruthy();
  expect(token).not.toBe('undefined');
  return token as string;
}

test('farmer and buyer log in, a trade settles, and the ledger verifies', async ({ page }) => {
  let farmerToken = '';
  let buyerToken = '';

  await test.step('Farmer logs in through the UI', async () => {
    farmerToken = await login(page, FARMER, 'farmer');
  });

  await test.step('Buyer logs in through the UI', async () => {
    buyerToken = await login(page, BUYER, 'buyer');
  });

  await test.step('Trade settles through the real API with browser JWTs', async () => {
    const listing = await fetch(`${API_BASE}/api/listings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${farmerToken}` },
      body: JSON.stringify({ crop: CROP, quantity_kg: 500, grade: 'A', ask_price_qtl: 3000, district: 'Pune' }),
    });
    expect(listing.status).toBe(201);
    expect((await listing.json()).id).toBeTruthy();

    const rfq = await fetch(`${API_BASE}/api/rfqs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${buyerToken}` },
      body: JSON.stringify({ crop: CROP, quantity_kg: 500, district: 'Pune' }),
    });
    expect(rfq.status).toBe(201);
    const rfqId = (await rfq.json()).id;

    const quote = await fetch(`${API_BASE}/api/rfqs/${rfqId}/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${farmerToken}` },
      body: JSON.stringify({ price_qtl: 3000 }),
    });
    expect(quote.status).toBe(201);
    const quoteId = (await quote.json()).id;

    const order = await fetch(`${API_BASE}/api/rfqs/${rfqId}/accept?quote_id=${quoteId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${buyerToken}` },
    });
    expect(order.status).toBe(201);
    // The accept endpoint returns {order_id, status}, not the full order body.
    const settled = await order.json();
    expect(settled.order_id).toBeTruthy();
    expect(settled.status).toBeTruthy();
  });

  await test.step('Ledger chain is still valid', async () => {
    const response = await fetch(`${API_BASE}/api/ledger/verify`);
    expect(response.ok).toBeTruthy();
    expect((await response.json()).valid).toBe(true);
  });
});
