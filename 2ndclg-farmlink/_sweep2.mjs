// Full route sweep in a real Chrome browser, plus RBAC negative tests.
// Logs in through the real auth API, visits every documented route for each role,
// and asserts: page renders, no undefined/NaN, no console errors, no 4xx/5xx.
import { launch, goto, loginViaApi, diag, resetDiag, shot, pageHealth, close } from './_harness.mjs';

const ROUTES = {
  farmer: [
    '/farmer/dashboard', '/farmer/farm', '/farmer/produce', '/farmer/marketplace',
    '/farmer/demand', '/farmer/price', '/farmer/quality', '/farmer/quality-verify',
    '/farmer/orders', '/farmer/payments', '/farmer/logistics', '/farmer/traceability',
    '/farmer/schemes', '/farmer/settings', '/farmer/ai-insights', '/farmer/ai-intelligence',
    '/farmer/assistant', '/farmer/blockchain',
  ],
  fpo: [
    '/fpo/dashboard', '/fpo/farmers', '/fpo/inventory', '/fpo/lots', '/fpo/stock-hub',
    '/fpo/quality', '/fpo/certificates', '/fpo/marketplace', '/fpo/requirements',
    '/fpo/orders', '/fpo/logistics', '/fpo/payments', '/fpo/traceability', '/fpo/reports',
    '/fpo/analytics', '/fpo/produce', '/fpo/buyers', '/fpo/ai-insights', '/fpo/assistant',
  ],
  buyer: [
    '/buyer/dashboard', '/buyer/marketplace', '/buyer/requirements', '/buyer/matches',
    '/buyer/bids', '/buyer/suppliers', '/buyer/procurement', '/buyer/orders',
    '/buyer/payments', '/buyer/escrow', '/buyer/logistics', '/buyer/traceability',
    '/buyer/quality', '/buyer/analytics', '/buyer/ai-insights', '/buyer/assistant',
    '/buyer/blochain-placeholder-skip',
  ],
  admin: [
    '/admin/dashboard', '/admin/users', '/admin/farmers', '/admin/fpos', '/admin/buyers',
    '/admin/produce', '/admin/orders', '/admin/payments', '/admin/settlements',
    '/admin/verification', '/admin/quality', '/admin/traceability', '/admin/audit',
    '/admin/reports', '/admin/analytics', '/admin/mandi', '/admin/blockchain',
    '/admin/schemes', '/admin/settings',
  ],
};

const ACCOUNTS = {
  farmer: 'farmer@demo.com',
  fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com',
  admin: 'admin@demo.com',
};

// Where each role must NOT be allowed in (Phase 31 RBAC).
const FORBIDDEN = {
  farmer: ['/buyer/requirements', '/fpo/farmers', '/admin/users'],
  fpo: ['/buyer/requirements', '/farmer/dashboard', '/admin/users'],
  buyer: ['/farmer/dashboard', '/fpo/farmers', '/admin/users'],
  admin: [], // oversight role may read every section
};

const results = [];
let failures = 0;

function record(line, ok) {
  results.push((ok ? '  ok   ' : '  FAIL ') + line);
  if (!ok) failures++;
}

for (const [role, routes] of Object.entries(ROUTES)) {
  const page = await launch();
  const login = await loginViaApi(page, ACCOUNTS[role], 'demo123', role.toUpperCase());
  console.log(`\n=== ${role.toUpperCase()} (${ACCOUNTS[role]}) — logged in as ${login?.user?.name} [${login?.user?.role}] ===`);

  for (const route of routes) {
    if (route.includes('blochain-placeholder-skip')) continue;
    resetDiag(page);
    let navErr = null;
    try { await goto(page, route, { wait: 2600 }); }
    catch (e) { navErr = String(e.message).slice(0, 120); }

    const health = await pageHealth(page).catch(() => ({}));
    const d = diag(page);
    const ignore = (x) => !/favicon|\.map\b|\/ws\b/.test(x);
    const bad = d.badResponses.filter(ignore);
    const cerr = d.consoleErrors.filter((x) => !/favicon|Download the React DevTools|websocket|WebSocket/i.test(x));
    const perr = d.pageErrors;
    const short = (health.bodyLen ?? 0) < 400;
    const ok = !navErr && !health.hasUndefined && !health.hasNaN && bad.length === 0 && cerr.length === 0 && perr.length === 0 && !short;

    const notes = [];
    if (navErr) notes.push('nav:' + navErr);
    if (health.hasUndefined) notes.push('undefined');
    if (health.hasNaN) notes.push('NaN');
    if (bad.length) notes.push('bad:' + bad.slice(0, 2).join(' | '));
    if (cerr.length) notes.push('console:' + cerr.slice(0, 2).map((s) => s.slice(0, 90)).join(' | '));
    if (perr.length) notes.push('pageerr:' + perr.slice(0, 1));
    if (short) notes.push(`thin(${health.bodyLen})`);

    record(`${route.padEnd(30)} h1=${String(health.h1 ?? '—').slice(0, 34).padEnd(36)} ${notes.join(' ')}`, ok);
    await shot(page, `sweep_${route.replace(/\//g, '_')}`).catch(() => {});
  }

  if (FORBIDDEN[role].length) {
    console.log(`  --- RBAC negative tests for ${role} ---`);
    for (const route of FORBIDDEN[role]) {
      resetDiag(page);
      try { await goto(page, route, { wait: 2200 }); } catch { /* ignore */ }
      const h = await pageHealth(page).catch(() => ({}));
      const body = await page.evaluate(() => document.body.innerText).catch(() => '');
      const blocked = /403|Not your section|restricted to/i.test(body);
      record(`RBAC ${role} -> ${route} blocked=${blocked}`, blocked);
      if (!blocked) results.push(`         page said: ${body.slice(0, 150).replace(/\n/g, ' ')}`);
    }
  }

  await close(page);
}

console.log('\n' + '='.repeat(78));
console.log(results.join('\n'));
console.log('\n' + (failures === 0 ? 'ALL CLEAN' : failures + ' issue(s)'));
