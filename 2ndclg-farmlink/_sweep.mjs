// Live browser verification of every role dashboard route.
// Uses the addInitScript-based login from _harness.mjs so there is no
// evaluate/navigation race. Captures console errors, page errors, bad HTTP
// responses, blank bodies and unresolved template artefacts, and writes a
// screenshot per route for visual review.
import { launch, goto, shot, diag, resetDiag, pageHealth, loginViaApi, close, BASE } from './_harness.mjs';
import fs from 'node:fs';

const ROUTES = {
  'farmer@demo.com': [
    'dashboard', 'marketplace', 'farm', 'produce', 'orders', 'logistics',
    'ai-intelligence', 'ai-insights', 'demand', 'price', 'quality-verify',
    'traceability', 'payments', 'schemes', 'assistant', 'settings', 'blockchain',
  ],
  'fpo@demo.com': [
    'dashboard', 'farmers', 'produce', 'stock-hub', 'inventory', 'orders',
    'buyers', 'marketplace', 'quality', 'payments', 'logistics', 'analytics',
    'ai-insights', 'schemes', 'assistant', 'settings', 'blockchain',
  ],
  'buyer@demo.com': [
    'dashboard', 'marketplace', 'orders', 'suppliers', 'procurement',
    'requirements', 'quality', 'payments', 'traceability', 'ai-insights',
    'schemes', 'assistant', 'settings', 'blockchain',
  ],
  'admin@demo.com': [
    'dashboard', 'users', 'farmers', 'fpos', 'buyers', 'produce', 'orders',
    'payments', 'settlements', 'verification', 'reports', 'schemes',
    'analytics', 'mandi', 'blockchain', 'settings',
  ],
};

const roleOf = (email) => email.split('@')[0];
const results = [];
const only = process.argv[2] || null;

const page = await launch({ viewport: { width: 1440, height: 900 } });

for (const [email, segs] of Object.entries(ROUTES)) {
  if (only && !email.includes(only)) continue;
  const role = roleOf(email);
  console.log(`\n=== ${role.toUpperCase()} (${email}) ===`);
  try {
    await loginViaApi(page, email);
  } catch (e) {
    console.log(`  login failed: ${String(e.message).slice(0, 160)}`);
    continue;
  }
  await page.waitForTimeout(800);

  for (const seg of segs) {
    resetDiag(page);
    const route = `/${role}/${seg}`;
    let health = null;
    let err = null;
    try {
      await goto(page, route, { wait: 3000 });
      health = await pageHealth(page);
      await shot(page, `sweep_${role}_${seg}`);
    } catch (e) {
      err = String(e?.message ?? e).slice(0, 200);
    }
    const d = diag(page);
    const row = {
      role, seg, route,
      h1: health?.h1 ?? null,
      bodyLen: health?.bodyLen ?? 0,
      hasUndefined: health?.hasUndefined ?? false,
      hasNaN: health?.hasNaN ?? false,
      hasNull: health?.hasNull ?? false,
      consoleErrors: d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m)).slice(0, 6),
      pageErrors: d.pageErrors.slice(0, 4),
      badResponses: d.badResponses.filter((m) => !/favicon/i.test(m)).slice(0, 8),
      navError: err,
    };
    results.push(row);
    const flags = [
      row.navError ? 'NAV-ERR' : '',
      row.pageErrors.length ? `PG-ERR(${row.pageErrors.length})` : '',
      row.consoleErrors.length ? `CONSOLE(${row.consoleErrors.length})` : '',
      row.badResponses.length ? `HTTP(${row.badResponses.length})` : '',
      row.bodyLen < 400 ? `THIN(${row.bodyLen})` : '',
      row.hasUndefined ? 'UNDEFINED' : '',
      row.hasNaN ? 'NAN' : '',
    ].filter(Boolean);
    console.log(`${flags.length ? '✗' : '✓'} ${route.padEnd(32)} h1=${(row.h1 || '—').slice(0, 26).padEnd(26)} ${flags.join(' ')}`);
  }
}

await close(page);
fs.writeFileSync('_baseline.json', JSON.stringify(results, null, 2));

const bad = results.filter(
  (r) => r.navError || r.pageErrors.length || r.consoleErrors.length || r.badResponses.length || r.bodyLen < 400 || r.hasUndefined || r.hasNaN,
);
console.log(`\n${'='.repeat(70)}`);
console.log(`${results.length - bad.length}/${results.length} routes clean`);
if (bad.length) {
  console.log(`\nIssues (${bad.length}):`);
  for (const r of bad) {
    console.log(`\n  ${r.route}`);
    if (r.navError) console.log(`    nav: ${r.navError}`);
    if (r.bodyLen < 400) console.log(`    thin body: ${r.bodyLen} chars (h1=${r.h1})`);
    if (r.hasUndefined) console.log(`    renders literal "undefined"`);
    if (r.hasNaN) console.log(`    renders "NaN"`);
    r.pageErrors.forEach((e) => console.log(`    pageerror: ${e}`));
    r.consoleErrors.forEach((e) => console.log(`    console: ${e.slice(0, 220)}`));
    r.badResponses.forEach((e) => console.log(`    http: ${e.replace(BASE, '').slice(0, 170)}`));
  }
}
