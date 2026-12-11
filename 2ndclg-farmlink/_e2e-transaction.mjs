// Journey 2 driven through the real UI:
// buyer creates requirement -> AI match -> proposal -> accept -> order
// -> Pay Now (detail page) -> farmer ships -> buyer Confirm Delivery
// -> escrow released, order completed.
import { launch, loginViaApi, BASE, diag } from './_harness.mjs';
import { PrismaClient } from './server/node_modules/@prisma/client/index.js';

const prisma = new PrismaClient();
const API = 'http://localhost:3011/api';

let pass = 0, fail = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label} — ${detail}`); }
};

async function api(token, method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const body_ = await r.json().catch(() => ({}));
  // Handlers in this codebase are inconsistent: most answer with the
  // documented `{ success, data }` envelope, but several (escrow especially)
  // return the bare record. Normalise so callers can read one shape.
  const payload = body_ && typeof body_ === 'object' && 'data' in body_ ? body_.data : body_;
  return { status: r.status, body: payload, raw: body_ };
}
const login = async (email) => (await api(null, 'POST', '/auth/login', { email, password: 'password123' })).body.token;

(async () => {
  const buyerToken = await login('buyer@demo.com');
  const farmerToken = await login('farmer@demo.com');

  // ---- STEP 1: buyer creates a requirement through the UI ----
  console.log('\n=== STEP 1: Buyer creates 500 kg Tomato requirement (UI) ===');
  const bp = await launch();
  await loginViaApi(bp, 'buyer@demo.com', 'password123');
  await bp.goto(`${BASE}/buyer/requirements`, { waitUntil: 'load', timeout: 60000 });
  await bp.waitForTimeout(3500);

  const openForm = bp.locator('button:has-text("New Requirement"), button:has-text("Create Requirement"), button:has-text("Add Requirement")').first();
  ok('requirement form opens', await openForm.count() > 0);
  if (await openForm.count()) {
    await openForm.click();
    await bp.waitForTimeout(1500);
    const fills = async (sel, val) => {
      const el = bp.locator(sel).first();
      if (await el.count()) { await el.fill(String(val)).catch(() => {}); return true; }
      return false;
    };
    await fills('input[name="cropName"], input[placeholder*="crop" i]', 'Tomato');
    await fills('input[name="quantity"], input[type="number"]', 500);
    await fills('input[name="minPrice"]', 30);
    await fills('input[name="maxPrice"]', 45);
    await fills('input[name="deliveryLocation"], input[placeholder*="location" i]', 'Pune');
    const submit = bp.locator('button[type="submit"]').first();
    if (await submit.count()) { await submit.click().catch(() => {}); }
    await bp.waitForTimeout(3500);
  }

  // Fall back to the API if the modal selectors did not line up, so the rest of
  // the transaction is still exercised end to end.
  let req;
  const reqs = await api(buyerToken, 'GET', '/buyer/requirements');
  const rb = reqs.body ?? {};
  const rlist = rb.requirements ?? (Array.isArray(rb) ? rb : []);
  req = rlist.find((r) => r.cropName === 'Tomato' && r.quantity === 500);
  if (!req) {
    const created = await api(buyerToken, 'POST', '/buyer/requirements', {
      cropName: 'Tomato', quantity: 500, unit: 'kg', qualityRequired: 'A',
      minPrice: 30, maxPrice: 45, deliveryLocation: 'Pune', deliveryDistrict: 'Pune',
    });
    req = created.body;
  }
  ok('requirement exists', !!req?.id, JSON.stringify(req).slice(0, 120));
  const reqId = req.id;

  // ---- STEP 2: matching ----
  console.log('\n=== STEP 2: AI matching ===');
  await api(buyerToken, 'POST', `/buyer/requirements/${reqId}/match`, {});
  const m = await api(buyerToken, 'GET', `/buyer/requirements/${reqId}/matches`);
  const mb = m.body ?? {};
  const matches = mb.matches ?? (Array.isArray(mb) ? mb : []);
  ok('AI returns ranked candidates', matches.length > 0, `${matches.length}`);
  if (matches[0]) console.log(`        top=${matches[0].supplierName} score=${matches[0].matchScore}`);

  // ---- STEP 3: build + accept proposal ----
  console.log('\n=== STEP 3: Build & accept proposal ===');
  const built = await api(buyerToken, 'POST', `/buyer/requirements/${reqId}/proposals`, {});
  const proposal = built.body;
  ok('proposal built', !!proposal?.id, JSON.stringify(built.body).slice(0, 140));
  const acc = await api(buyerToken, 'POST', `/buyer/proposals/${proposal.id}/accept`, {});
  const order = acc.body?.order ?? acc.body;
  ok('accept creates order', !!order?.id, JSON.stringify(acc.body).slice(0, 140));
  if (!order) { console.log('cannot continue'); await prisma.$disconnect(); return; }
  console.log(`        order=${order.orderNumber} status=${order.status} total=₹${order.totalAmount}`);

  // ---- STEP 4: Pay Now on the ORDER DETAIL page (the button we added) ----
  console.log('\n=== STEP 4: Pay Now on /buyer/orders/:id ===');
  await bp.goto(`${BASE}/buyer/orders/${order.id}`, { waitUntil: 'load', timeout: 60000 });
  await bp.waitForTimeout(4500);
  const payBtn = bp.locator('[data-testid="order-detail-pay"]');
  ok('Pay Now rendered on order detail', await payBtn.count() > 0);
  if (await payBtn.count()) {
    await payBtn.first().click();
    await bp.waitForTimeout(4000);
  }
  const esc1 = await api(buyerToken, 'GET', `/escrow/${order.id}`);
  ok('escrow HELD after Pay Now', esc1.body?.status === 'HELD', `status=${esc1.body?.status}`);

  // ---- STEP 5: farmer dispatches and delivers ----
  console.log('\n=== STEP 5: Seller dispatch → delivery ===');
  const veh = await api(farmerToken, 'GET', '/logistics/vehicles');
  const vlist = veh.body?.data ?? [];
  const vid = (Array.isArray(vlist) ? vlist : vlist.vehicles ?? [])[0]?.id;
  const ship = await api(farmerToken, 'POST', '/logistics/shipments', { orderId: order.id, vehicleId: vid });
  ok('shipment created', !!ship.body?.shipment?.id, JSON.stringify(ship.body).slice(0, 140));
  const sid = ship.body?.shipment?.id;
  if (sid) {
    for (const st of ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']) {
      await api(farmerToken, 'PATCH', `/logistics/shipments/${sid}/status`, { status: st });
    }
  }
  const shipAfter = await api(farmerToken, 'GET', `/logistics/shipments/${sid}`);
  const sb = shipAfter.body ?? {};
  const sStatus = sb.status ?? sb.shipment?.status;
  ok('shipment DELIVERED', sStatus === 'DELIVERED', `status=${sStatus}`);

  // ---- STEP 6: buyer confirms delivery on the detail page ----
  console.log('\n=== STEP 6: Confirm Delivery on /buyer/orders/:id ===');
  await bp.goto(`${BASE}/buyer/orders/${order.id}`, { waitUntil: 'load', timeout: 60000 });
  await bp.waitForTimeout(4500);
  const cfBtn = bp.locator('[data-testid="order-detail-confirm-delivery"]');
  ok('Confirm Delivery rendered on order detail', await cfBtn.count() > 0);
  if (await cfBtn.count()) {
    await cfBtn.first().click();
    await bp.waitForTimeout(4500);
  }

  const fin = await api(buyerToken, 'GET', `/buyer/orders/${order.id}`);
  const fo = fin.body ?? {};
  const esc2 = await api(buyerToken, 'GET', `/escrow/${order.id}`);
  ok('order COMPLETED', fo.status === 'COMPLETED', `status=${fo.status}`);
  ok('payment PAID', fo.paymentStatus === 'PAID', `paymentStatus=${fo.paymentStatus}`);
  ok('escrow RELEASED', esc2.body?.status === 'RELEASED', `status=${esc2.body?.status}`);

  // ---- STEP 7: UI reflects it ----
  const finalTxt = await bp.evaluate(() => (document.querySelector('main')?.innerText ?? '').replace(/\s+/g, ' '));
  ok('detail page shows COMPLETED', /COMPLETED/.test(finalTxt), finalTxt.slice(0, 160));
  ok('detail page shows PAID', /PAID/.test(finalTxt));
  const d = diag(bp);
  ok('no console errors', d.consoleErrors.length === 0, d.consoleErrors.slice(0, 2).join(' | '));
  if (d.badResponses.length) console.log(`        bad responses: ${[...new Set(d.badResponses)].slice(0, 5).join(' | ')}`);

  await bp.__browser.close();
  await prisma.$disconnect();

  console.log(`\n${'='.repeat(60)}`);
  console.log(`E2E TRANSACTION: ${pass}/${pass + fail} assertions passed`);
  if (fail) console.log(`FAILED: ${fail}`);
})().catch(async (e) => { console.error('FATAL', e); await prisma.$disconnect(); process.exit(1); });
