// Focused live probe of the routes reported as broken in the previous session's
// sweep, plus the role dashboards. Captures body length, h1, and console/HTTP errors.
import { launch, loginViaApi, close, pageHealth, BASE } from './_harness.mjs';

const TARGETS = [
  ['farmer@demo.com', '/farmer/produce'],
  ['farmer@demo.com', '/farmer/payments'],
  ['farmer@demo.com', '/farmer/dashboard'],
  ['farmer@demo.com', '/farmer/price'],
  ['fpo@demo.com', '/fpo/orders'],
  ['fpo@demo.com', '/fpo/dashboard'],
  ['buyer@demo.com', '/buyer/traceability'],
  ['buyer@demo.com', '/buyer/dashboard'],
  ['admin@demo.com', '/admin/produce'],
  ['admin@demo.com', '/admin/verification'],
  ['admin@demo.com', '/admin/reports'],
  ['admin@demo.com', '/admin/schemes'],
  ['admin@demo.com', '/admin/dashboard'],
];

const page = await launch();
let session = null;

for (const [email, route] of TARGETS) {
  if (session !== email) {
    await loginViaApi(page, email);
    session = email;
  }
  const before = page.__diag.badResponses.length;
  await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(2500);
  const h = await pageHealth(page);
  const newBad = page.__diag.badResponses.slice(before);
  const errs = page.__diag.consoleErrors.slice(-3);
  const flag = h.bodyLen < 500 ? 'THIN ' : '     ';
  console.log(`${flag}${route.padEnd(26)} len=${String(h.bodyLen).padStart(6)} h1=${JSON.stringify(h.h1)}${h.hasNaN ? ' NaN!' : ''}${h.hasUndefined ? ' undefined!' : ''}`);
  for (const b of newBad) console.log(`        HTTP ${b}`);
  for (const e of errs) console.log(`        CONSOLE ${e.slice(0, 140)}`);
  page.__diag.consoleErrors.length = 0;
}

await close(page);
