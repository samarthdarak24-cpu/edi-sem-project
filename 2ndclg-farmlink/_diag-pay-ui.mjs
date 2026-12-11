import { chromium } from 'playwright';

const WEB = 'http://localhost:5173';
const REF = process.argv[2] || 'KNX-621848';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
page.on('response', async (r) => {
  if (r.url().includes('/api/orders/') && r.request().method() === 'POST') {
    let b = '';
    try { b = JSON.stringify(await r.json()).slice(0, 200); } catch { /* ignore */ }
    console.log('  POST', r.url().split('/api/')[1], r.status(), b);
  }
});

await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.locator('input[placeholder="Mobile Number or Email"]').fill('buyer@demo.com');
await page.locator('input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(3500);
await page.goto(WEB + '/buyer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);

const row = page.locator('tr[data-row-id]', { hasText: REF }).first();
console.log('row count:', await row.count(), 'url:', page.url());
if (await row.count()) {
  console.log('row text:', (await row.innerText()).replace(/\s+/g, ' ').slice(0, 400));
  console.log('payment cell:', await row.locator('[data-payment-status]').getAttribute('data-payment-status'));
  console.log('buttons:', await row.locator('button').allTextContents());
  if (await row.locator('button', { hasText: 'Pay Now' }).count()) {
    console.log('clicking Pay Now again...');
    await row.locator('button', { hasText: 'Pay Now' }).click();
    await page.waitForTimeout(3500);
    console.log('after click buttons:', await row.locator('button').allTextContents());
    console.log('after click payment cell:', await row.locator('[data-payment-status]').getAttribute('data-payment-status'));
  }
  await row.locator('button').filter({ hasText: /^Confirm$/ }).first().click().catch(() => {});
  await page.waitForTimeout(3000);
  console.log('after confirm order body has COMPLETED/RELEASED:', /COMPLETED|RELEASED|Completed|Released/i.test(await page.locator('body').innerText()));
}
console.log('page errors:', errs.length ? errs : '(none)');
await browser.close();
