// Verify the PRODUCTION build served by the API on a single origin (:3011).
// The dev server (:5173) is a different code path — this checks the real bundle.
import { launch, close } from './_harness.mjs';

const BASE = 'http://localhost:3011';
const page = await launch({ viewport: { width: 1440, height: 900 } });

const errs = [];
page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) errs.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));

const results = [];
const check = (l, ok, d = '') => { results.push({ l, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${d ? ' — ' + d : ''}`); };

// landing
await page.goto(`${BASE}/`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(2500);
let h1 = await page.evaluate(() => document.querySelector('h1')?.innerText?.trim() ?? null);
let len = await page.evaluate(() => document.body.innerText.length);
check('landing renders', len > 500, `bodyLen=${len} h1=${JSON.stringify(h1)}`);

// login via UI
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);
await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill('buyer@demo.com');
await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(5000);
check('login lands on buyer dashboard', page.url().includes('/buyer/dashboard'), page.url().replace(BASE, ''));

// deep link + data
errs.length = 0;
await page.goto(`${BASE}/buyer/orders`, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(4000);
const rows = await page.evaluate(() => document.querySelectorAll('table tbody tr').length);
h1 = await page.evaluate(() => document.querySelector('h1')?.innerText?.trim() ?? null);
check('deep link /buyer/orders works', !h1?.includes('404'), `h1=${JSON.stringify(h1)}`);
check('buyer orders show data', rows > 0, `rows=${rows}`);
check('no API errors in production bundle', errs.length === 0, errs.slice(0, 4).join(' | '));

await page.screenshot({ path: '_shots/_prod-buyer-orders.png' });
await close(page);

const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed ====`);
for (const f of failed) console.log(` FAIL ${f.l}: ${f.d}`);
