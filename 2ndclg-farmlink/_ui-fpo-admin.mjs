// UI tests: admin farmer verification + FPO aggregation batch creation.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, shot, close, API } from './_harness.mjs';

const j = async (path, token) => {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const unwrap = (b) => b?.data ?? b;

const page = await launch({ viewport: { width: 1440, height: 900 } });

// ---------------- ADMIN verification ----------------
const admin = await loginViaApi(page, 'admin@demo.com');
await page.waitForTimeout(700);
const pvBefore = unwrap((await j('/api/admin/verify/farmers', admin.token)).body) ?? [];
console.log('pending verifications before:', pvBefore.length);
resetDiag(page);
await goto(page, '/admin/verification', { wait: 3000 });
const approveBtn = page.getByRole('button', { name: /Approve/i }).first();
if (await approveBtn.count()) {
  await approveBtn.click();
  console.log('✓ clicked Approve');
  await page.waitForTimeout(4000);
  await shot(page, 'ui_admin_verify_after');
} else {
  console.log('! no Approve button found');
}
const pvAfter = unwrap((await j('/api/admin/verify/farmers', admin.token)).body) ?? [];
console.log('pending verifications after :', pvAfter.length);

// ---------------- FPO aggregation ----------------
const fpo = await loginViaApi(page, 'fpo@demo.com');
await page.waitForTimeout(700);
const aggBefore = unwrap((await j('/api/fpo/aggregation', fpo.token)).body);
const bBefore = aggBefore?.batches ?? aggBefore ?? [];
console.log('\naggregation batches before:', Array.isArray(bBefore) ? bBefore.length : '?');
resetDiag(page);
await goto(page, '/fpo/stock-hub', { wait: 3500 });
const createBtn = page.getByRole('button', { name: /New Batch/i }).first();
if (await createBtn.count()) {
  await createBtn.click();
  await page.waitForTimeout(1500);
  const sel = page.locator('div.fixed.inset-0').filter({ hasText: 'Create Aggregation Batch' }).locator('select').first();
  const opts = await sel.locator('option').allTextContents().catch(() => []);
  console.log('crop options:', opts.filter((o) => !/Choose a crop/i.test(o)).slice(0, 3).join(' || '));
  const values = await sel.locator('option').evaluateAll((els) => els.map((e) => e.value).filter(Boolean));
  if (values.length) {
    await sel.selectOption(values[0]);
    await page.waitForTimeout(800);
    const batchBtn = page.getByRole('button', { name: /^Create Batch$/i }).first();
    if (await batchBtn.count()) {
      await batchBtn.click();
      console.log('✓ clicked Create Batch');
      await page.waitForTimeout(5000);
      await shot(page, 'ui_fpo_agg_after');
    } else console.log('! no Create Batch button');
  } else {
    console.log('! no crop options to aggregate');
  }
} else {
  console.log('! no Create Aggregation button');
}
const aggAfter = unwrap((await j('/api/fpo/aggregation', fpo.token)).body);
const bAfter = aggAfter?.batches ?? aggAfter ?? [];
console.log('aggregation batches after :', Array.isArray(bAfter) ? bAfter.length : '?');

const d = diag(page);
const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
const health = await pageHealth(page);
console.log('\n--- UI HEALTH ---');
console.log('h1:', health.h1, '| bodyLen:', health.bodyLen, '| consoleErrors:', conErr.length, '| pageErrors:', d.pageErrors.length);
conErr.slice(0, 5).forEach((e) => console.log('   CON:', e.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((e) => console.log('   PAGEERR:', e.slice(0, 200)));

const adminOk = pvAfter.length < pvBefore.length;
const fpoOk = Array.isArray(bAfter) && Array.isArray(bBefore) && bAfter.length > bBefore.length;
console.log('\nRESULT admin verify:', adminOk ? '✅ approval persisted' : '⚠ no change');
console.log('RESULT fpo aggregation:', fpoOk ? '✅ batch created' : '⚠ no change');
await close(page);
