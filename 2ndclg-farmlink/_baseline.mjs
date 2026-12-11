// Baseline route sweep in a real Chrome browser.
// Logs in via the real login API, then visits every route and records the
// console/network/rendering health of each page.
import { launch, goto, loginViaApi, diag, resetDiag, shot, pageHealth, BASE, close } from './_harness.mjs';

const ROUTES = {
  farmer: [
    '/farmer/dashboard', '/farmer/farm', '/farmer/produce', '/farmer/marketplace',
    '/farmer/demand', '/farmer/price', '/farmer/quality-verify', '/farmer/orders',
    '/farmer/payments', '/farmer/logistics', '/farmer/traceability', '/farmer/schemes',
    '/farmer/settings', '/farmer/ai-insights', '/farmer/assistant', '/farmer/blockchain',
  ],
  fpo: [
    '/fpo/dashboard', '/fpo/farmers', '/fpo/inventory', '/fpo/stock-hub', '/fpo/quality',
    '/fpo/marketplace', '/fpo/orders', '/fpo/logistics', '/fpo/payments',
    '/fpo/analytics', '/fpo/produce', '/fpo/buyers', '/fpo/ai-insights', '/fpo/assistant',
  ],
  buyer: [
    '/buyer/dashboard', '/buyer/marketplace', '/buyer/requirements', '/buyer/suppliers',
    '/buyer/procurement', '/buyer/orders', '/buyer/payments', '/buyer/traceability',
    '/buyer/quality', '/buyer/ai-insights', '/buyer/assistant',
  ],
  admin: [
    '/admin/dashboard', '/admin/users', '/admin/farmers', '/admin/fpos', '/admin/buyers',
    '/admin/orders', '/admin/payments', '/admin/settlements', '/admin/reports',
    '/admin/analytics', '/admin/mandi', '/admin/blockchain',
  ],
};

const ACCOUNTS = {
  farmer: 'farmer@demo.com',
  fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com',
  admin: 'admin@demo.com',
};

const out = {};

for (const [role, routes] of Object.entries(ROUTES)) {
  const page = await launch();
  const login = await loginViaApi(page, ACCOUNTS[role], 'demo123', role.toUpperCase());
  out[role] = { login: { ok: !!login?.token, user: login?.user }, routes: {} };

  for (const r of routes) {
    resetDiag(page);
    let err = null;
    try {
      await goto(page, r, { wait: 3000 });
    } catch (e) { err = String(e.message).slice(0, 120); }

    const health = await pageHealth(page).catch(() => ({}));
    const d = diag(page);
    const name = r.replace(/^\//, '').replace(/\//g, '_');
    await shot(page, `base_${name}`).catch(() => {});

    const interestingBad = d.badResponses.filter((x) => !/favicon|\.map\b/.test(x));
    const interestingFail = d.failedRequests.filter((x) => !/favicon|\.map\b/.test(x));

    out[role].routes[r] = {
      navError: err,
      finalUrl: page.url().replace(BASE, ''),
      h1: health.h1,
      bodyLen: health.bodyLen,
      blank: (health.bodyLen ?? 0) < 200,
      hasUndefined: health.hasUndefined,
      hasNaN: health.hasNaN,
      consoleErrors: d.consoleErrors.slice(0, 4),
      pageErrors: d.pageErrors.slice(0, 4),
      badResponses: interestingBad.slice(0, 6),
      failedRequests: interestingFail.slice(0, 4),
    };
    const s = out[role].routes[r];
    const flag = (s.blank ? 'BLANK ' : '') + (s.pageErrors.length ? 'PAGEERR ' : '') +
      (s.consoleErrors.length ? 'CONSOLE ' : '') + (s.badResponses.length ? 'NET ' : '') +
      (s.hasUndefined ? 'UNDEF ' : '') + (s.hasNaN ? 'NAN ' : '');
    console.log(`${r.padEnd(34)} ${String(s.bodyLen).padStart(6)}  ${flag}${s.h1 ?? ''}`);
  }
  await close(page);
}

import fs from 'node:fs';
fs.writeFileSync('_baseline.json', JSON.stringify(out, null, 2));
console.log('\nWrote _baseline.json');
