import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * U-05 / U-06 evidence: real PNG screenshots of the FPO and admin zones.
 *
 * Honest scope note: this checkout has no dedicated /admin/fraud or
 * /admin/grievance route. The closest real surfaces are captured instead —
 * Quality Analytics (flag/fraud signals), the Verification queue, the Audit
 * (hash-chained ledger) page and the admin dashboard's open-disputes KPI.
 */
const PORT = Number(process.env.E2E_SHOTS_PORT ?? 4177);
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

async function capture(page: Page, route: string, file: string) {
  await page.goto(route);
  await expect(page).toHaveURL(new RegExp(route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // Let lazy chunks, backend sync and charts settle before the PNG is taken.
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(SHOTS, file), fullPage: true });
  console.log(`[screenshot] ${route} -> reports/screenshots/${file}`);
}

test('U-05 FPO inventory, analytics, logistics and stock hub screenshots', async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await signIn(page, 'fpo@demo.com', 'fpo');
  await capture(page, '/fpo/dashboard', 'u05-fpo-dashboard.png');
  await capture(page, '/fpo/inventory', 'u05-fpo-inventory.png');
  await capture(page, '/fpo/analytics', 'u05-fpo-analytics.png');
  await capture(page, '/fpo/logistics', 'u05-fpo-logistics.png');
  await capture(page, '/fpo/stock-hub', 'u05-fpo-stock-hub-aggregation.png');
});

test('U-06 admin verification, quality, dispute KPI, audit and ledger screenshots', async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await signIn(page, 'admin@demo.com', 'admin');
  await capture(page, '/admin/dashboard', 'u06-admin-dashboard-open-disputes.png');
  await capture(page, '/admin/verification', 'u06-admin-verification-queue.png');
  await capture(page, '/admin/quality', 'u06-admin-quality-fraud-signals.png');
  await capture(page, '/admin/audit', 'u06-admin-audit-ledger.png');
  await capture(page, '/admin/blockchain', 'u06-admin-ledger-verify.png');
  await capture(page, '/admin/settlements', 'u06-admin-settlements.png');
});
