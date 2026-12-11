import { chromium } from 'playwright';

const routes = {
  buyer: ['marketplace', 'orders', 'suppliers', 'procurement', 'bulk-procurement', 'insights', 'profile', 'requirements', 'matches', 'bids', 'quality', 'traceability', 'payments', 'escrow', 'logistics', 'analytics', 'ai-insights', 'schemes', 'assistant', 'blockchain', 'settings'],
  fpo: ['farmers', 'produce', 'stock-hub', 'aggregation', 'lots', 'listings', 'inventory', 'notifications', 'profile', 'settlements', 'orders', 'buyers', 'marketplace', 'requirements', 'quality', 'certificates', 'payments', 'logistics', 'traceability', 'analytics', 'reports', 'ai-insights', 'schemes', 'assistant', 'settings', 'blockchain'],
};

const browser = await chromium.launch({ headless: true });
const results = [];

for (const role of ['buyer', 'fpo']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const consoleErrors = [];
  const pageErrors = [];
  const failed = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 200)));
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/api/') && r.status() >= 400) failed.push(`${r.status()} ${r.request().method()} ${u.replace('http://localhost:5173', '')}`);
  });

  await page.goto('http://localhost:5173/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: role === 'buyer' ? 'Buyer' : 'Fpo', exact: true }).click();
  await page.getByPlaceholder('Mobile Number or Email').first().fill(`${role}@demo.com`);
  await page.locator('input[type="password"]').first().fill('password123');
  await page.getByRole('button', { name: /sign in|log in|continue/i }).first().click();
  await page.waitForTimeout(2500);

  for (const seg of routes[role]) {
    consoleErrors.length = 0; pageErrors.length = 0; failed.length = 0;
    await page.goto(`http://localhost:5173/${role}/${seg}`, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const body = await page.locator('body').innerText().catch(() => '');
    const badText = /Something went wrong|Failed to load|Cannot read|undefined is not|Application error|Not Found/i.test(body);
    results.push({
      role, seg,
      url: page.url().replace('http://localhost:5173', ''),
      chars: body.length,
      badText,
      consoleErrors: [...new Set(consoleErrors)].slice(0, 4),
      pageErrors: [...new Set(pageErrors)].slice(0, 3),
      failed: [...new Set(failed)].slice(0, 6),
    });
    console.log(`${role}/${seg} :: ${body.length}c ${badText ? 'BAD_TEXT' : ''} ${failed.length ? `API_FAIL=${failed.length}` : ''} ${pageErrors.length ? `JS_ERR=${pageErrors.length}` : ''}`);
    if (failed.length) console.log('   ', [...new Set(failed)].slice(0, 4).join(' | '));
    if (pageErrors.length) console.log('   JS:', [...new Set(pageErrors)].slice(0, 2).join(' | '));
  }
  await page.close();
}

console.log('\n=== SUMMARY ===');
const bad = results.filter(r => r.badText || r.pageErrors.length || r.failed.length || r.consoleErrors.length);
console.log(`routes=${results.length} flagged=${bad.length}`);
for (const r of bad) {
  console.log(`\n${r.role}/${r.seg} (${r.url}) chars=${r.chars} badText=${r.badText}`);
  if (r.pageErrors.length) console.log('  JS:', r.pageErrors.join(' | '));
  if (r.failed.length) console.log('  API:', r.failed.join(' | '));
  if (r.consoleErrors.length) console.log('  CONSOLE:', r.consoleErrors.join(' | '));
}
await browser.close();
