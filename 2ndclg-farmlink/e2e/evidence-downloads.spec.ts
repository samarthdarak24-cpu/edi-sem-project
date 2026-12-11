import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * Proof that "Download PDF" now saves a file.
 *
 * The certificate button previously only raised a toast, and the invoice route
 * served HTML behind a manual Print -> Save as PDF step, so no click ever
 * produced a .pdf. The certificate is exercised through the real UI (download
 * event + bytes on disk); the invoice is checked against the endpoint with the
 * same auth the browser uses.
 */
const PORT = Number(process.env.E2E_SHOTS_PORT ?? 4179);
const APP = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const OUT = path.resolve('reports/downloads');
let server: Server | undefined;

test.beforeAll(async () => { server = await startEvidenceServer(PORT); });
test.afterAll(async () => { await stopEvidenceServer(server); });

test.use({ baseURL: APP, acceptDownloads: true });

fs.mkdirSync(OUT, { recursive: true });

async function signIn(page: Page, email: string, zone: string) {
  await page.goto('/login');
  await page.getByPlaceholder('Mobile Number or Email').fill(email);
  await page.getByPlaceholder('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(new RegExp(`/${zone}/dashboard`), { timeout: 30_000 });
}

function assertPdf(file: string) {
  const head = fs.readFileSync(file).subarray(0, 5).toString('latin1');
  expect(head, `${file} should start with %PDF`).toBe('%PDF-');
  expect(fs.statSync(file).size).toBeGreaterThan(1000);
}

test('certificate download saves a real PDF from the UI', async ({ page }) => {
  page.setDefaultTimeout(45_000);
  await signIn(page, 'farmer@demo.com', 'farmer');
  await page.goto('/farmer/quality-verify');
  await page.getByPlaceholder('Enter your full name').waitFor({ timeout: 1000 }).catch(() => undefined);

  // The Certificates tab lists only scans that produced a certificate. Target
  // the tab role: the sidebar also has a "Certificates" link, and clicking that
  // navigates away instead of switching tabs.
  await page.getByRole('tab', { name: /Certificates/i }).click();

  const button = page.getByTestId('certificate-download').first();
  await expect(button).toBeVisible({ timeout: 40_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 40_000 }),
    button.click(),
  ]);

  expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
  const target = path.join(OUT, 'ui-certificate.pdf');
  await download.saveAs(target);
  assertPdf(target);
  console.log(`[download] ${download.suggestedFilename()} -> reports/downloads/ui-certificate.pdf`);
});

test('invoice endpoint returns a PDF with attachment headers', async ({ page }) => {
  page.setDefaultTimeout(45_000);
  await signIn(page, 'farmer@demo.com', 'farmer');

  const orders = await page.evaluate(async () => {
    const token = localStorage.getItem('kisanexus_token');
    const res = await fetch('/api/farmer/orders', { headers: { Authorization: `Bearer ${token}` } });
    return res.json();
  });
  const rows = (orders?.data?.orders || orders?.data || orders?.orders || []);
  const orderId = rows?.[0]?.id;
  expect(orderId, 'seed data should provide at least one order').toBeTruthy();

  const res = await page.evaluate(async (id) => {
    const token = localStorage.getItem('kisanexus_token');
    const r = await fetch(`/api/orders/${id}/invoice.pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const buffer = await r.arrayBuffer();
    return {
      status: r.status,
      type: r.headers.get('content-type'),
      disposition: r.headers.get('content-disposition'),
      head: String.fromCharCode(...new Uint8Array(buffer).slice(0, 5)),
      size: buffer.byteLength,
    };
  }, orderId);

  expect(res.status).toBe(200);
  expect(res.type).toContain('application/pdf');
  expect(res.disposition).toContain('attachment');
  expect(res.head).toBe('%PDF-');
  expect(res.size).toBeGreaterThan(1000);
});
