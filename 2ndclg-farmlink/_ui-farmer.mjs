// Farmer write-flow UI test: Add Produce (create listing) + Quality scan.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, shot, close, API } from './_harness.mjs';

const j = async (path, token, method = 'GET', body = null) => {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const unwrap = (b) => b?.data ?? b;

const page = await launch({ viewport: { width: 1440, height: 900 } });
const auth = await loginViaApi(page, 'farmer@demo.com');
const token = auth.token;
await page.waitForTimeout(800);

const before = unwrap((await j('/api/farmer/produce', token)).body);
const beforeList = Array.isArray(before) ? before : (before?.produce ?? before?.listings ?? []);
console.log('farmer produce before:', beforeList.length);

// ---------- Add Produce ----------
resetDiag(page);
await goto(page, '/farmer/produce', { wait: 3000 });
await page.getByRole('button', { name: /Add Produce/i }).first().click();
const modal = page.locator('div.fixed.inset-0').filter({ hasText: 'Add Produce' }).first();
await modal.waitFor({ timeout: 10000 });
console.log('✓ opened Add Produce modal');

const stamp = 'UI-' + Date.now().toString(36);
await modal.locator('select').first().selectOption('Tomato');
await modal.getByPlaceholder('e.g. Nashik').fill('Pune ' + stamp);
await modal.getByPlaceholder('2500').fill('500');
await modal.locator('input[type=date]').fill('2026-09-30');
await modal.locator('select').nth(1).selectOption('A');
await modal.getByPlaceholder('2800').fill('2800');
console.log('✓ filled produce form (Tomato 500kg @2800 Pune ' + stamp + ')');

await modal.getByRole('button', { name: /Publish Produce/i }).click();
await page.waitForTimeout(4000);
await shot(page, 'ui_farmer_produce_after');

const after = unwrap((await j('/api/farmer/produce', token)).body);
const afterList = Array.isArray(after) ? after : (after?.produce ?? after?.listings ?? []);
console.log('farmer produce after :', afterList.length);
const newest = afterList.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
console.log('newest listing       :', newest?.cropName, newest?.quantity, newest?.unit, '@', newest?.expectedPrice, '| status', newest?.status, '| loc', newest?.location);

// ---------- Quality scan ----------
await goto(page, '/farmer/quality-verify', { wait: 3500 });
const qHealth = await pageHealth(page);
console.log('\nquality page h1:', qHealth.h1, '| bodyLen:', qHealth.bodyLen);
const scanBtn = page.getByRole('button', { name: /Scan|Analyze|Verify|Run/i }).first();
const hasScan = await scanBtn.count();
console.log('scan-ish button present:', hasScan > 0);
if (hasScan) {
  await scanBtn.click().catch(() => {});
  await page.waitForTimeout(4000);
  await shot(page, 'ui_farmer_quality_after');
}

const d = diag(page);
const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
console.log('\n--- UI HEALTH ---');
console.log('consoleErrors:', conErr.length, '| pageErrors:', d.pageErrors.length);
conErr.slice(0, 5).forEach((e) => console.log('   CON:', e.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((e) => console.log('   PAGEERR:', e.slice(0, 200)));

const ok = afterList.length > beforeList.length && String(newest?.cropName).toLowerCase().includes('tomato');
console.log('\nRESULT produce:', ok ? '✅ Add Produce persisted via UI' : '❌ produce not created via UI');
await close(page);
process.exit(ok ? 0 : 1);
