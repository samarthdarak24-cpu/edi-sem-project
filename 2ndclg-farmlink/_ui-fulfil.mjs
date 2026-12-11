// Fulfilment UI: FPO marks the paid procurement order shipped -> delivered,
// then the buyer confirms delivery from the order detail screen.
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

const ORDER_ID = process.argv[2] || 'cmuon9ced003nyitgvo76dcb9';

const page = await launch({ viewport: { width: 1440, height: 900 } });
const fpo = await loginViaApi(page, 'fpo@demo.com');
await page.waitForTimeout(800);

const before = unwrap((await j(`/api/fpo/orders`, fpo.token)).body);
const beforeList = Array.isArray(before) ? before : (before?.orders ?? []);
const target = beforeList.find((o) => o.id === ORDER_ID);
console.log('target order:', target?.orderNumber, '| status', target?.status);

resetDiag(page);
await goto(page, '/fpo/logistics', { wait: 3500 });

const card = page.locator(`[data-row-id="${ORDER_ID}"]`).first();
const cardCount = await card.count();
console.log('order card present in FPO logistics:', cardCount > 0);

if (cardCount) {
  const shipBtn = card.getByRole('button', { name: /Mark Shipped/i });
  if (await shipBtn.count()) {
    await shipBtn.first().click();
    console.log('✓ clicked Mark Shipped');
    await page.waitForTimeout(4000);
  } else {
    console.log('! no Mark Shipped button (status?)');
  }
  const card2 = page.locator(`[data-row-id="${ORDER_ID}"]`).first();
  const delBtn = card2.getByRole('button', { name: /Mark Delivered/i });
  if (await delBtn.count()) {
    await delBtn.first().click();
    console.log('✓ clicked Mark Delivered');
    await page.waitForTimeout(4000);
  } else {
    console.log('! no Mark Delivered button');
  }
}
await shot(page, 'ui_fulfil_fpo_after');

const mid = unwrap((await j(`/api/fpo/orders`, fpo.token)).body);
const midList = Array.isArray(mid) ? mid : (mid?.orders ?? []);
console.log('order status after FPO actions:', midList.find((o) => o.id === ORDER_ID)?.status);

// ---- buyer confirms delivery ----
const buyer = await loginViaApi(page, 'buyer@demo.com');
await page.waitForTimeout(800);
resetDiag(page);
await goto(page, `/buyer/orders/${ORDER_ID}`, { wait: 3500 });
const confirmBtn = page.getByRole('button', { name: /Confirm Delivery/i });
const hasConfirm = await confirmBtn.count();
console.log('buyer Confirm Delivery button present:', hasConfirm > 0);
if (hasConfirm) {
  await confirmBtn.first().click();
  console.log('✓ clicked Confirm Delivery');
  await page.waitForTimeout(5000);
}
await shot(page, 'ui_fulfil_buyer_after');

const esc = unwrap((await j(`/api/escrow/${ORDER_ID}`, buyer.token)).body);
console.log('escrow status:', esc?.status);
const fin = unwrap((await j(`/api/buyer/orders/${ORDER_ID}`, buyer.token)).body);
console.log('final order status:', fin?.status, '| paymentStatus:', fin?.paymentStatus);

const d = diag(page);
const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
const health = await pageHealth(page);
console.log('\n--- UI HEALTH ---');
console.log('h1:', health.h1, '| bodyLen:', health.bodyLen, '| consoleErrors:', conErr.length, '| pageErrors:', d.pageErrors.length);
conErr.slice(0, 5).forEach((e) => console.log('   CON:', e.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((e) => console.log('   PAGEERR:', e.slice(0, 200)));

const ok = ['RELEASED', 'RELEASE_PENDING'].includes(esc?.status);
console.log('\nRESULT:', ok ? '✅ FPO shipped+delivered and buyer confirmed -> escrow released (via UI)' : '❌ fulfilment UI incomplete');
await close(page);
process.exit(ok ? 0 : 1);
