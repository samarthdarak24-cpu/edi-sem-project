// Full-role browser verification: renders each role's core routes in real Chrome,
// captures visible data, and reports console/HTTP errors.
import { launch, loginViaApi, close, pageHealth, diag, BASE, SHOTS } from './_harness.mjs';

const ROLES = [
  ['farmer@demo.com', [
    '/farmer/dashboard', '/farmer/produce', '/farmer/payments', '/farmer/orders',
    '/farmer/quality', '/farmer/quality-verify', '/farmer/marketplace', '/farmer/traceability',
    '/farmer/logistics', '/farmer/demand', '/farmer/price', '/farmer/schemes', '/farmer/settings',
  ]],
  ['fpo@demo.com', [
    '/fpo/dashboard', '/fpo/farmers', '/fpo/inventory', '/fpo/orders',
    '/fpo/quality', '/fpo/payments', '/fpo/logistics', '/fpo/marketplace', '/fpo/reports',
  ]],
  ['buyer@demo.com', [
    '/buyer/dashboard', '/buyer/marketplace', '/buyer/requirements', '/buyer/orders',
    '/buyer/payments', '/buyer/suppliers', '/buyer/quality', '/buyer/traceability', '/buyer/procurement',
  ]],
  ['admin@demo.com', [
    '/admin/dashboard', '/admin/orders', '/admin/users', '/admin/payments',
    '/admin/reports', '/admin/verification', '/admin/produce',
  ]],
];

const page = await launch();
let session = null;
let thin = [];
let errs = [];

for (const [email, routes] of ROLES) {
  console.log(`\n=== ${email} ===`);
  await loginViaApi(page, email);
  session = email;

  for (const r of routes) {
    const before = page.__diag.badResponses.length;
    page.__diag.consoleErrors.length = 0;

    await page.goto(BASE + r, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(2500);
    const h = await pageHealth(page);
    const bad = page.__diag.badResponses.slice(before);
    const ce = page.__diag.consoleErrors.slice();
    page.__diag.badResponses.length = 0;

    const isThin = h.bodyLen < 700;
    if (isThin) thin.push(r);
    if (bad.length || ce.length) errs.push({ r, bad, ce });

    console.log(`${isThin ? 'THIN ' : '  OK '}${r.padEnd(26)} len=${String(h.bodyLen).padStart(6)}${h.hasNaN ? ' NaN!' : ''}${h.hasUndefined ? ' UNDEF!' : ''}`);
    for (const b of bad) console.log(`        HTTP ${b}`);
    for (const e of ce) console.log(`        CONSOLE ${e.slice(0, 130)}`);
  }
}

// Confirm the admin dashboard crop column now resolves.
await loginViaApi(page, 'admin@demo.com');
await page.goto(BASE + '/admin/dashboard', { waitUntil: 'load' });
await page.waitForTimeout(2500);
const txt = await page.evaluate(() => document.body.innerText);
const hasCrop = /Tomato|Onion|Grapes|Pomegranate|Wheat|Chilli/.test(txt);
const hasDash = txt.includes('Platform Overview');
console.log(`\nadmin/dashboard: heading=${hasDash} cropNames=${hasCrop}`);
await page.screenshot({ path: SHOTS + '/admin-dashboard-fixed.png', fullPage: true });

console.log('\n=== SUMMARY ===');
console.log('thin routes:', thin.length ? thin.join(', ') : 'none');
console.log('routes with errors:', errs.length);
for (const e of errs) console.log('  ', e.r, e.bad, e.ce.map((x) => x.slice(0, 90)));

await close(page);
