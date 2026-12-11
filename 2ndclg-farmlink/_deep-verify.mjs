// Deep content verification: does each page render REAL backend data, or just chrome?
// Distinguishes "page mounted" from "page shows seeded DB rows".
import { launch, loginViaApi, goto, close, diag, API, BASE } from './_harness.mjs';

const ROUTES = [
  ['farmer', '/farmer/dashboard', ['₹', 'Dashboard']],
  ['farmer', '/farmer/produce', []],
  ['farmer', '/farmer/orders', []],
  ['farmer', '/farmer/payments', ['₹']],
  ['farmer', '/farmer/logistics', []],
  ['farmer', '/farmer/traceability', []],
  ['farmer', '/farmer/quality-verify', []],
  ['farmer', '/farmer/price', []],
  ['farmer', '/farmer/demand', []],
  ['fpo', '/fpo/dashboard', ['₹']],
  ['fpo', '/fpo/farmers', []],
  ['fpo', '/fpo/inventory', []],
  ['fpo', '/fpo/stock-hub', []],
  ['fpo', '/fpo/quality', []],
  ['fpo', '/fpo/orders', []],
  ['fpo', '/fpo/marketplace', []],
  ['fpo', '/fpo/payments', ['₹']],
  ['fpo', '/fpo/logistics', []],
  ['buyer', '/buyer/dashboard', ['₹']],
  ['buyer', '/buyer/marketplace', []],
  ['buyer', '/buyer/requirements', []],
  ['buyer', '/buyer/orders', []],
  ['buyer', '/buyer/payments', ['₹']],
  ['buyer', '/buyer/suppliers', []],
  ['buyer', '/buyer/quality', []],
  ['buyer', '/buyer/traceability', []],
  ['admin', '/admin/dashboard', []],
  ['admin', '/admin/users', []],
  ['admin', '/admin/orders', []],
  ['admin', '/admin/payments', ['₹']],
];

const CREDS = {
  farmer: 'farmer@demo.com',
  fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com',
  admin: 'admin@demo.com',
};

const results = [];
let page = null;
let currentRole = null;

for (const [role, route, mustInclude] of ROUTES) {
  try {
    if (currentRole !== role) {
      if (page) await close(page);
      page = await launch();
      await loginViaApi(page, CREDS[role]);
      currentRole = role;
    }
    await goto(page, route, { wait: 2600 });
    const info = await page.evaluate(() => {
      const body = document.body?.innerText ?? '';
      return {
        len: body.length,
        h1: document.querySelector('h1')?.innerText?.trim() ?? null,
        rupees: (body.match(/₹/g) || []).length,
        digits: (body.match(/\d/g) || []).length,
        tables: document.querySelectorAll('table').length,
        cards: document.querySelectorAll('[class*="rounded-2xl"],[class*="rounded-xl"],[class*="rounded-3xl"]').length,
        svg: document.querySelectorAll('svg').length,
        canvas: document.querySelectorAll('canvas').length,
        hasUndefined: /\bundefined\b/i.test(body),
        hasNaN: /\bNaN\b/.test(body),
        loading: /Loading|Fetching|Please wait/i.test(body),
        emptyState: /No .{0,30}(found|yet|available)|Nothing to show|No data/i.test(body),
        text: body.slice(0, 700),
      };
    });
    const d = diag(page);
    const missing = mustInclude.filter((s) => !info.text.includes(s) && !(s === '₹' && info.rupees > 0));
    results.push({ role, route, ...info, missing, errs: d.consoleErrors.length, bad: d.badResponses.length, badList: d.badResponses.slice(0, 3) });
    const flag = info.len < 900 ? 'THIN' : missing.length ? 'DATA?' : 'OK  ';
    console.log(`${flag} ${route.padEnd(30)} len=${String(info.len).padStart(5)} ₹=${String(info.rupees).padStart(3)} cards=${String(info.cards).padStart(3)} chart=${info.canvas + info.svg} undef=${info.hasUndefined ? 'Y' : 'n'} err=${d.consoleErrors.length} http4xx=${d.badResponses.length} h1=${info.h1 ?? '-'}`);
  } catch (err) {
    console.log(`CRASH ${route.padEnd(30)} ${String(err.message).slice(0, 90)}`);
    results.push({ role, route, crash: String(err.message).slice(0, 200) });
  }
}
if (page) await close(page);

console.log('\n=== PROBLEM ROUTES ===');
for (const r of results) {
  if (r.crash) console.log(`CRASH ${r.route}: ${r.crash}`);
  else if (r.len < 900 || r.hasUndefined || r.errs || r.bad || r.missing.length)
    console.log(`${r.route} :: len=${r.len} undef=${r.hasUndefined} NaN=${r.hasNaN} err=${r.errs} bad=${r.bad} missing=${JSON.stringify(r.missing)} ${JSON.stringify(r.badList)}`);
}
