import { chromium } from 'playwright';
const WEB = 'http://localhost:5173';
const API = 'http://127.0.0.1:3011/api';
const LOCATION = 'NashikE2EChain';
const apiToken = async (email) => (await (await fetch(API + '/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: 'password123' }),
})).json()).token;
const browser = await chromium.launch({ headless: true });

async function loginViaUI(page, email) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    await page.locator('input[placeholder="Mobile Number or Email"]').fill(email);
    await page.locator('input[type="password"]').first().fill('password123');
    await page.locator('button[type="submit"]').first().click();
    try {
      await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 12000 });
      break;
    } catch {
      console.log('login retry', email, attempt, 'url=', page.url(), 'body=', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 200));
      if (attempt === 2) throw new Error('UI login failed for ' + email);
    }
  }
  await page.waitForTimeout(1500);
  console.log('logged in as', email, '->', page.url());
}
async function logout(page) {
  await page.evaluate(() => {
    for (const k of ['kisanexus_token', 'kisanexus_user', 'kn_token', 'kn_user', 'kn_role']) localStorage.removeItem(k);
  });
  await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
}
const drawerBtn = (page, text) =>
  page.locator('div.fixed.inset-0').last().locator('button', { hasText: text }).first();

const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('dialog', async (d) => { await d.accept(); });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERR ' + String(e).slice(0, 140)));
let createdOrder = null;
page.on('response', async (r) => {
  if (r.request().method() === 'POST' && r.url().includes('/api/orders')) {
    try {
      const j = await r.json();
      createdOrder = { status: r.status(), id: j.id, orderNumber: j.orderNumber };
    } catch { /* ignore */ }
  }
});

// Seed a listing OWNED BY farmer@demo.com so the seller side can legitimately
// see the order. (The first marketplace card can belong to any farmer.)
const seedToken = await apiToken('farmer@demo.com');
const seeded = await (await fetch(API + '/farmer/produce', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + seedToken },
  body: JSON.stringify({
    cropName: 'Onion', variety: 'Nashik Red (E2E browser)', description: 'E2E connectivity test lot',
    quantity: 460, unit: 'kg', expectedPrice: 2800, qualityGrade: 'A',
    harvestDate: '2026-12-20', location: LOCATION, status: 'ACTIVE',
  }),
})).json();
console.log('SEEDED listing', seeded?.data?.id, seeded?.data?.batchCode);

// buyer places order via UI on that exact listing (filtered by unique location)
await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/marketplace', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
await page.locator('input[placeholder="Search crops, farmers, locations..."]').fill(LOCATION);
await page.waitForTimeout(3000);
console.log('marketplace cards after filter:', await page.locator('button', { hasText: 'Buy Now' }).count());
await page.locator('button', { hasText: 'Buy Now' }).first().click();
await page.waitForTimeout(800);
await page.locator('input[type="number"]').first().fill('100');
await page.locator('input[placeholder="e.g. Mumbai, Maharashtra"]').fill('Pune E2EChain2');
await page.locator('button', { hasText: 'Confirm Order' }).click();
await page.waitForTimeout(3500);
console.log('BUYER created:', JSON.stringify(createdOrder));
const ref = createdOrder?.orderNumber || '';
await page.screenshot({ path: 'reports/connectivity-buyer-order.png' });

// farmer sees + acts (accept -> prepare -> ready -> handover blocked pre-pay)
await logout(page);
await loginViaUI(page, 'farmer@demo.com');
await page.goto(WEB + '/farmer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
if (ref) {
  await page.locator('input[placeholder*="Search by order"]').first().fill(ref);
  await page.waitForTimeout(1500);
}
let body = await page.locator('body').innerText();
console.log('FARMER sees new order:', ref ? body.includes(ref) : '(no ref)');
await page.locator('button', { hasText: 'View Details' }).first().click();
await page.waitForTimeout(1500);
console.log('drawer Accept visible:', await drawerBtn(page, 'Accept Order').count());
await drawerBtn(page, 'Accept Order').click();
await page.waitForTimeout(2500);
console.log('drawer Start Preparing visible:', await drawerBtn(page, 'Start Preparing').count());
await drawerBtn(page, 'Start Preparing').click();
await page.waitForTimeout(2000);
console.log('drawer Mark Ready visible:', await drawerBtn(page, 'Mark Ready for Pickup').count());
await drawerBtn(page, 'Mark Ready for Pickup').click();
await page.waitForTimeout(2000);
console.log('drawer Confirm Handover visible:', await drawerBtn(page, 'Confirm Handover').count());
await drawerBtn(page, 'Confirm Handover').click();
await page.waitForTimeout(2500);
body = await page.locator('body').innerText();
console.log('handover blocked pre-pay (escrow msg):', /escrow/i.test(body));
await page.screenshot({ path: 'reports/connectivity-farmer-orders.png' });

// buyer pays
await logout(page);
await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
body = await page.locator('body').innerText();
console.log('BUYER orders shows order:', ref ? body.includes(ref) : '?');
const row = page.locator('tr[data-row-id]', { hasText: ref }).first();
console.log('buyer row found:', await row.count());
await row.locator('button', { hasText: 'Pay Now' }).click();
await page.waitForTimeout(3500);
body = await page.locator('body').innerText();
console.log('after pay, row payment cell:', await row.locator('[data-payment-status]').getAttribute('data-payment-status'));
console.log('after pay, row buttons:', await row.locator('button').allTextContents());
console.log('after pay, row pay button gone:', !(await row.locator('button', { hasText: 'Pay Now' }).count()));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3500);
const rowAfterReload = page.locator('tr[data-row-id]', { hasText: ref }).first();
console.log('after reload, row buttons:', await rowAfterReload.locator('button').allTextContents());

// farmer handover now works
await logout(page);
await loginViaUI(page, 'farmer@demo.com');
await page.goto(WEB + '/farmer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
if (ref) {
  await page.locator('input[placeholder*="Search by order"]').first().fill(ref);
  await page.waitForTimeout(1500);
}
// Order is READY (not in Action Required) — click the list row itself.
await page.locator('div.group.rounded-2xl', { hasText: ref }).first().click();
await page.waitForTimeout(1500);
console.log('farmer handover btn:', await drawerBtn(page, 'Confirm Handover').count());
await drawerBtn(page, 'Confirm Handover').click();
await page.waitForTimeout(2500);
body = await page.locator('body').innerText();
console.log('farmer shipped (Track Shipment):', body.includes('Track Shipment'));
await page.screenshot({ path: 'reports/connectivity-farmer-shipped.png' });

// buyer confirms delivery -> escrow released
await logout(page);
await loginViaUI(page, 'buyer@demo.com');
await page.goto(WEB + '/buyer/orders', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(5000);
await page.reload({ waitUntil: 'domcontentloaded' }); // force a fresh backend sync after the seller shipped
await page.waitForTimeout(3000);
const row2 = page.locator('tr[data-row-id]', { hasText: ref }).first();
console.log('buyer row found:', await row2.count(), '| confirm btn:', await row2.locator('button', { hasText: 'Confirm' }).count());
console.log('buyer row text:', (await row2.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 250));
console.log('buyer token present:', await page.evaluate(() => !!(localStorage.getItem('kisanexus_token') || localStorage.getItem('kn_token'))));
await row2.locator('button', { hasText: 'Confirm' }).first().waitFor({ timeout: 20000 });
await row2.locator('button', { hasText: 'Confirm' }).click();
await page.waitForTimeout(3500);
body = await page.locator('body').innerText();
console.log('after confirm RELEASED/COMPLETED visible:', /RELEASED|COMPLETED|Released|Completed/.test(body));
await page.screenshot({ path: 'reports/connectivity-buyer-confirm.png' });
console.log('PAGE ERRORS:', errs.length ? [...new Set(errs)].slice(0, 4).join(' ; ') : '(none)');
await ctx.close();

// demo-mode preset browser migrates to live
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
console.log('demo-preset browser POST /orders seen:', posts2.length ? posts2.join(',') : '(none)');
await ctx2.close();
await browser.close();
