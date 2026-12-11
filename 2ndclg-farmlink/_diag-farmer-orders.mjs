import { chromium } from 'playwright';
const WEB = 'http://localhost:5173';
const REF = process.argv[2] || 'KNX-582659';
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR', String(e).slice(0, 200)));
page.on('response', (r) => {
  if (r.status() >= 400 && r.url().includes('/api/')) console.log('HTTP', r.status(), r.url().replace(WEB, ''));
});

await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2000);
await page.locator('input[placeholder="Mobile Number or Email"]').fill('farmer@demo.com');
await page.locator('input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 15000 });
await page.waitForTimeout(2500);
await page.goto(WEB + '/farmer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(6000);

const body = await page.locator('body').innerText();
console.log('URL', page.url());
console.log('BODY has ref:', body.includes(REF));
console.log('body snapshot:', body.replace(/\s+/g, ' ').slice(0, 900));
console.log('buttons:', (await page.locator('button').allTextContents()).filter(Boolean).slice(0, 30));
console.log('inputs:', await page.locator('input').count(), await page.locator('input').evaluateAll((els) => els.map((e) => e.placeholder)));
await page.screenshot({ path: 'reports/diag-farmer-orders-state.png', fullPage: true });

if (await page.locator('input[placeholder*="Search by order"]').count()) {
  await page.locator('input[placeholder*="Search by order"]').first().fill(REF);
  await page.waitForTimeout(1500);
  const b2 = await page.locator('body').innerText();
  console.log('after search body has ref:', b2.includes(REF));
  console.log('after body:', b2.replace(/\s+/g, ' ').slice(0, 500));
}
await browser.close();
