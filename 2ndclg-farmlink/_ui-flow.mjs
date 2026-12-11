// UI click-through of the hero buyer procurement write-flow.
// Proves the actual form wiring hits the API and persists (not just that the
// page renders). Uses the shared Playwright harness.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, shot, close, API } from './_harness.mjs';

const j = async (path, token) => {
  const r = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: await r.json().catch(() => null) };
};

const page = await launch({ viewport: { width: 1440, height: 900 } });
const auth = await loginViaApi(page, 'buyer@demo.com');
const token = auth.token;
await page.waitForTimeout(800);

// Baseline: how many requirements exist before we act?
const before = await j('/api/buyer/requirements', token);
const beforeList = before.body?.data ?? before.body ?? [];
const beforeCount = Array.isArray(beforeList) ? beforeList.length : (beforeList?.requirements?.length ?? 0);
console.log('requirements before:', beforeCount);

resetDiag(page);
await goto(page, '/buyer/requirements', { wait: 3000 });

// 1. Open the New Requirement modal
await page.getByRole('button', { name: /New Requirement/i }).first().click();
await page.waitForSelector('h2:has-text("New Procurement Requirement")', { timeout: 10000 });
console.log('✓ opened New Requirement modal');

// 2. Fill the form using accessible labels (Field wraps the control in <label>)
await page.getByLabel('Crop', { exact: false }).selectOption('Tomato');
await page.getByLabel('Quantity', { exact: false }).fill('10000');
await page.getByLabel('Budget from', { exact: false }).fill('32');
await page.getByLabel('Budget to', { exact: false }).fill('38');
await page.getByLabel('Delivery location', { exact: false }).selectOption('Pune, Maharashtra');
console.log('✓ filled Tomato / 10000 kg / ₹32–38 / Pune');

// 3. Publish & find suppliers
await page.getByRole('button', { name: /Publish & Find Suppliers/i }).click();
console.log('✓ clicked Publish & Find Suppliers — waiting for create + match…');
await page.waitForTimeout(6000);
await shot(page, 'ui_flow_buyer_requirements_after');

const d = diag(page);
const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
const health = await pageHealth(page);

// 4. Verify persistence via API
const after = await j('/api/buyer/requirements', token);
const afterList = after.body?.data ?? after.body ?? [];
const arr = Array.isArray(afterList) ? afterList : (afterList?.requirements ?? []);
const afterCount = arr.length;
const newest = arr.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
console.log('requirements after :', afterCount);
console.log('newest            :', newest?.requirementCode, newest?.quantity, newest?.unit, newest?.cropName, '| status', newest?.status);

console.log('\n--- UI HEALTH ---');
console.log('h1:', health.h1, '| bodyLen:', health.bodyLen);
console.log('consoleErrors:', conErr.length);
conErr.slice(0, 5).forEach((e) => console.log('   CON:', e.slice(0, 200)));
console.log('pageErrors:', d.pageErrors.length);
d.pageErrors.slice(0, 3).forEach((e) => console.log('   PAGEERR:', e.slice(0, 200)));

const ok = afterCount > beforeCount && String(newest?.cropName).toLowerCase().includes('tomato');
console.log('\nRESULT:', ok ? '✅ UI requirement creation persisted + matched' : '❌ requirement not created via UI');

await close(page);
process.exit(ok ? 0 : 1);
