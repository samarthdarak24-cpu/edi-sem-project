// Browser check against the DEPLOYED link.
import { launch, close } from './_harness.mjs';

const BASE = process.env.LIVE_URL || 'https://389db6f49606405f84c11a755b4bb655.sg2.agentos-app.run';
const page = await launch({ viewport: { width: 1440, height: 900 } });

const errs = [];
page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) errs.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));

const results = [];
const check = (l, ok, d = '') => { results.push({ l, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${d ? ' — ' + d : ''}`); };

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(4000);
let len = await page.evaluate(() => document.body.innerText.length);
let h1 = await page.evaluate(() => document.querySelector('h1')?.innerText?.trim() ?? null);
check('landing renders on live link', len > 500, `bodyLen=${len} h1=${JSON.stringify(h1)}`);

await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(2500);
await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill('buyer@demo.com');
await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(6000);
check('login works on live link', page.url().includes('/buyer/dashboard'), page.url().replace(BASE, ''));

errs.length = 0;
await page.goto(`${BASE}/buyer/orders`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(5000);
const rows = await page.evaluate(() => document.querySelectorAll('table tbody tr').length);
check('buyer orders render live data', rows > 0, `rows=${rows}`);
check('no API errors on live link', errs.length === 0, errs.slice(0, 4).join(' | '));

await page.screenshot({ path: '_shots/_live-buyer-orders.png' });

// admin sanity
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(2000);
await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill('admin@demo.com');
await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(6000);
await page.goto(`${BASE}/admin/orders`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(5000);
const arows = await page.evaluate(() => document.querySelectorAll('table tbody tr').length);
check('admin orders render live data', arows > 0, `rows=${arows}`);
await page.screenshot({ path: '_shots/_live-admin-orders.png' });

await close(page);
const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed ====`);
for (const f of failed) console.log(` FAIL ${f.l}: ${f.d}`);
