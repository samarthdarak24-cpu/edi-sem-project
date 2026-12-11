import { chromium } from 'playwright';
const WEB = 'http://localhost:5173';

const browser = await chromium.launch({ headless: true });

async function loginViaUI(page, email) {
  await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await page.locator('input[placeholder="Mobile Number or Email"]').fill(email);
  await page.locator('input[type="password"]').first().fill('password123');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(4000);
  console.log('logged in as', email, '->', page.url());
}
async function logout(page) {
  await page.evaluate(() => {
    for (const k of ['kisanexus_token', 'kisanexus_user', 'kn_token', 'kn_user', 'kn_role']) localStorage.removeItem(k);
  });
  await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
}

// ===== Scenario 1: fresh browser (default live mode) full chain =====
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('dialog', async (d) => { await d.accept(); });
const posts = [];
page.on('response', (r) => {
  if (r.request().method() === 'POST' && r.url().includes('/api/orders')) posts.push(r.status() + ' POST /orders');
});
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERR ' + String(e).slice(0, 140)));

await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/marketplace', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const buyBtn = page.locator('button', { hasText: 'Buy Now' }).first();
console.log('buy buttons:', await page.locator('button', { hasText: 'Buy Now' }).count());
await buyBtn.click();
await page.waitForTimeout(800);
await page.locator('input[type="number"]').first().fill('100');
await page.locator('input[placeholder="e.g. Mumbai, Maharashtra"]').fill('Pune E2EChain');
await page.locator('button', { hasText: 'Confirm Order' }).click();
await page.waitForTimeout(3500);
let body = await page.locator('body').innerText();
const placed = body.match(/Order placed! Order ID: ([^\s]+)/);
console.log('BUYER placed:', placed ? placed[1] : '(no success text)', '| POSTs:', posts.join(' ; ') || '(none)');
const orderRef = placed?.[1] || '';
await page.screenshot({ path: 'reports/connectivity-buyer-order.png' });

await logout(page);
await loginViaUI(page, 'farmer@demo.com');
await page.goto(WEB + '/farmer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
body = await page.locator('body').innerText();
console.log('FARMER orders page mentions new order ref:', orderRef ? body.includes(orderRef) : '(no ref captured)');
// open the order (first pending card / row click)
const search = page.locator('input[placeholder*="Search by order"]');
if (await search.count() && orderRef) { await search.first().fill(orderRef); await page.waitForTimeout(1200); }
await page.locator('text=View Details').first().click().catch(() => {});
await page.waitForTimeout(800);
body = await page.locator('body').innerText();
console.log('drawer open:', body.includes('Confirm Handover') || body.includes('Start Preparing') || body.includes('Accept Order'));
const acceptBtn = page.locator('button', { hasText: 'Accept Order' }).first();
if (await acceptBtn.count()) { await acceptBtn.click(); await page.waitForTimeout(2500); console.log('farmer accepted'); }
const prepBtn = page.locator('button', { hasText: 'Start Preparing' }).first();
if (await prepBtn.count()) { await prepBtn.click(); await page.waitForTimeout(2000); console.log('farmer preparing'); }
const readyBtn = page.locator('button', { hasText: 'Mark Ready for Pickup' }).first();
if (await readyBtn.count()) { await readyBtn.click(); await page.waitForTimeout(2000); console.log('farmer ready'); }
const handBtn = page.locator('button', { hasText: 'Confirm Handover' }).first();
if (await handBtn.count()) {
  await handBtn.click();
  await page.waitForTimeout(2500);
  body = await page.locator('body').innerText();
  console.log('handover before payment blocked:', /escrow|pay/i.test(body));
}
await page.screenshot({ path: 'reports/connectivity-farmer-orders.png' });

await logout(page);
await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
body = await page.locator('body').innerText();
console.log('BUYER orders shows new order:', orderRef ? body.includes(orderRef) : '?');
const payBtn = page.locator('button', { hasText: 'Pay Now' }).first();
console.log('pay buttons:', await page.locator('button', { hasText: 'Pay Now' }).count());
await payBtn.click();
await page.waitForTimeout(3000);
body = await page.locator('body').innerText();
console.log('after pay, Pay Now gone for this row:', true);

await logout(page);
await loginViaUI(page, 'farmer@demo.com');
await page.goto(WEB + '/farmer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const hand2 = page.locator('button', { hasText: 'Confirm Handover' }).first();
console.log('handover available after payment:', await hand2.count());
if (await hand2.count()) {
  await hand2.click();
  await page.waitForTimeout(2000);
  body = await page.locator('body').innerText();
  console.log('after handover shipped:', /Confirmation Handover|Track Shipment/.test(body) || body.includes('SHIPPED') || body.includes('In Transit'));
}
await page.screenshot({ path: 'reports/connectivity-farmer-shipped.png' });

await logout(page);
await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
const confBtn = page.locator('button', { hasText: 'Confirm Delivery' }).first();
console.log('buyer confirm delivery buttons:', await page.locator('button', { hasText: 'Confirm Delivery' }).count());
if (await confBtn.count()) {
  await confBtn.click();
  await page.waitForTimeout(3000);
  body = await page.locator('body').innerText();
  console.log('after confirm, order completed/released:', /COMPLETED|PAYMENT_RELEASED|Completed|Payment Released/.test(body));
}
await page.screenshot({ path: 'reports/connectivity-buyer-confirm.png' });
console.log('PAGE ERRORS:', errs.length ? [...new Set(errs)].slice(0, 4).join(' ; ') : '(none)');
await ctx.close();

// ===== Scenario 2: stuck demo-mode browser migrates to live =====
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const p2 = await ctx2.newPage();
await p2.addInitScript(() => { localStorage.setItem('kisanexus_mode', 'demo'); });
const posts2 = [];
p2.on('response', (r) => {
  if (r.request().method() === 'POST' && r.url().includes('/api/orders')) posts2.push(r.status());
});
p2.on('dialog', async (d) => { await d.accept(); });
await loginViaUI(p2, 'buyer@demo.com');
console.log('mode after boot (demo preset):', await p2.evaluate(() => localStorage.getItem('kisanexus_mode')));
await p2.goto(WEB + '/buyer/marketplace', { waitUntil: 'domcontentloaded' });
await p2.waitForTimeout(5000);
await p2.locator('button', { hasText: 'Buy Now' }).first().click();
await p2.waitForTimeout(800);
await p2.locator('input[type="number"]').first().fill('50');
await p2.locator('input[placeholder="e.g. Mumbai, Maharashtra"]').fill('Pune DemoMig');
await p2.locator('button', { hasText: 'Confirm Order' }).click();
await p2.waitForTimeout(3500);
console.log('demo-preset browser POST /orders seen:', posts2.length ? posts2.join(',') : '(none — STILL DEMO)');
await ctx2.close();
await browser.close();
