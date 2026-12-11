import { launch, loginViaApi, close, pageHealth, diag, BASE } from './_harness.mjs';

const ADMIN_ROUTES = [
  '/admin/dashboard',
  '/admin/users', '/admin/farmers', '/admin/fpos', '/admin/buyers',
  '/admin/produce', '/admin/orders', '/admin/payments', '/admin/settlements',
  '/admin/verification', '/admin/reports', '/admin/schemes', '/admin/analytics',
  '/admin/mandi', '/admin/blockchain', '/admin/settings',
];

const page = await launch();
await loginViaApi(page, 'admin@demo.com');

for (const r of ADMIN_ROUTES) {
  const before = page.__diag.badResponses.length;
  await page.goto(BASE + r, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2200);
  const h = await pageHealth(page);
  const bad = page.__diag.badResponses.slice(before);
  const flag = h.bodyLen < 900 ? 'THIN ' : '     ';
  console.log(`${flag}${r.padEnd(24)} len=${String(h.bodyLen).padStart(6)}${h.hasNaN ? ' NaN!' : ''}${h.hasUndefined ? ' UNDEF!' : ''}`);
  for (const b of bad) console.log(`        HTTP ${b}`);
  page.__diag.badResponses.length = 0;
}

// Assert the dashboard actually shows backend numbers.
await page.goto(BASE + '/admin/dashboard', { waitUntil: 'load' });
await page.waitForTimeout(2500);
const body = await page.evaluate(() => document.body.innerText);
console.log('\n=== /admin/dashboard visible text ===');
console.log(body.slice(0, 900));
console.log('\n=== diagnostics ===');
console.log(JSON.stringify(diag(page), null, 2).slice(0, 1200));

await close(page);
