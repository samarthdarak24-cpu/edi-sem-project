import { launch, goto, diag, resetDiag, loginViaApi, close, shot } from './_harness.mjs';

const page = await launch({ viewport: { width: 1440, height: 900 } });
const results = [];

async function visit(role, email, seg, expectText) {
  await loginViaApi(page, email);
  await page.waitForTimeout(600);
  resetDiag(page);
  await goto(page, `/${role}/${seg}`, { wait: 2200 });
  const h = await page.evaluate(() => {
    const b = document.body.innerText;
    return { bodyLen: b.length, hasUndef: /\bundefined\b/.test(b), hasNaN: /\bNaN\b/.test(b),
      text: b.replace(/\s+/g, ' ').slice(0, 400) };
  });
  const d = diag(page);
  const hit = expectText ? h.text.includes(expectText) : true;
  results.push({ role, seg, bodyLen: h.bodyLen, hasUndef: h.hasUndef, hasNaN: h.hasNaN,
    console: d.consoleErrors.length, http: d.badResponses.length, pe: d.pageErrors.length, found: hit, expectText });
  console.log(`${role}/${seg}`.padEnd(22), 'body=' + h.bodyLen, 'undef=' + h.hasUndef, 'nan=' + h.hasNaN,
    'console=' + d.consoleErrors.length, 'http=' + d.badResponses.length, 'pe=' + d.pageErrors.length,
    expectText ? ('found="' + expectText + '":' + hit) : '');
  await shot(page, `ui_${role}_${seg}`);
}

// Buyer should see the procurement order just created via API (KNX-PROC-704064 or any KNX-PROC).
await visit('buyer', 'buyer@demo.com', 'orders', 'KNX-PROC');
await visit('buyer', 'buyer@demo.com', 'requirements', 'Tomato');
await visit('buyer', 'buyer@demo.com', 'traceability', 'Tomato');
// FPO seller should see the sale in orders.
await visit('fpo', 'fpo@demo.com', 'orders', 'KNX-PROC');
await visit('fpo', 'fpo@demo.com', 'inventory', null);

await close(page);
const bad = results.filter(r => r.hasUndef || r.hasNaN || r.console || r.http || r.pe || !r.found);
console.log('\n=== UI VERIFY SUMMARY ===');
console.log(`checked ${results.length} pages, issues: ${bad.length}`);
for (const r of bad) console.log('  ISSUE', r);
process.exit(bad.length ? 1 : 0);
