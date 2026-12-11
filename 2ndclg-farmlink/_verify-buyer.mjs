import { launch, goto, shot, diag, resetDiag, loginViaApi, close, BASE } from './_harness.mjs';

const page = await launch({ viewport: { width: 1440, height: 900 } });
await loginViaApi(page, 'buyer@demo.com');
await page.waitForTimeout(800);

const checks = [];
for (const seg of ['requirements', 'matches', 'bids', 'analytics', 'procurement']) {
  resetDiag(page);
  await goto(page, `/buyer/${seg}`, { wait: 2000 });
  const h = await page.evaluate(() => ({
    bodyLen: document.body.innerText.length,
    text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 600),
    cards: document.querySelectorAll('[data-testid="supplier-card"], .rounded-2xl, table tbody tr').length,
  }));
  const d = diag(page);
  const real = /%|\$|KNX|ORD-|₹\d|qtl|T\b|kg|eligible|score/i.test(h.text);
  checks.push({ seg, bodyLen: h.bodyLen, realContent: real, console: d.consoleErrors.length, http: d.badResponses.length, pe: d.pageErrors.length });
  console.log(`${seg.padEnd(13)} body=${h.bodyLen} real=${real} console=${d.consoleErrors.length} http=${d.badResponses.length} pe=${d.pageErrors.length}`);
  console.log('   sample:', h.text.slice(0, 220));
}

await close(page);
console.log('\nSUMMARY:', JSON.stringify(checks, null, 0));
