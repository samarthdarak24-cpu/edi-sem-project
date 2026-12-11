// ============================================================================
// KisanNexus / FarmLink — FULL order lifecycle walk-through
//
// Creates three brand-new accounts (FARMER, BUYER, FPO), then drives the
// complete commercial flow exactly the way the web client does:
//
//   farmer creates produce -> publishes -> buyer discovers it in the
//   marketplace -> places an order -> pays (escrow hold) -> farmer accepts &
//   ships -> buyer confirms delivery -> escrow releases -> payments settle.
//
// Every step prints its HTTP status so the first broken link is obvious.
//
// Run:  node full-flow-check.mjs
// Env:  API=http://localhost:3011/api
// ============================================================================

const BASE = process.env.API || 'http://localhost:3011/api';
const STAMP = Date.now();

const accounts = {
  FARMER: { name: `Flow Farmer ${STAMP}`, email: `flowfarmer${STAMP}@demo.com`, password: 'password123', role: 'FARMER' },
  BUYER: { name: `Flow Buyer ${STAMP}`, email: `flowbuyer${STAMP}@demo.com`, password: 'password123', role: 'BUYER' },
  FPO: { name: `Flow FPO ${STAMP}`, email: `flowfpo${STAMP}@demo.com`, password: 'password123', role: 'FPO' },
};

const tokens = {};
const results = [];
const state = {};

function step(n, label, status, note = '', ok = null) {
  const passed = ok === null ? status < 400 : ok;
  results.push({ n, label, status, note, passed });
  const flag = passed ? 'PASS' : 'FAIL';
  console.log(`${flag}  ${String(n).padStart(2)}. ${label.padEnd(52)} [${status}]${note ? '  ' + note : ''}`);
  return passed;
}

async function api(method, path, role, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (role && tokens[role]) headers.Authorization = `Bearer ${tokens[role]}`;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    return { status: 0, json: null, text: `NETWORK ERROR: ${e.message}` };
  }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

// The API wraps payloads inconsistently; dig out the useful object.
function unwrap(j) {
  if (!j) return null;
  if (j.data !== undefined) return j.data;
  return j;
}

async function main() {
  console.log(`API: ${BASE}\n`);

  // ---------------------------------------------------------------- accounts
  console.log('== ACCOUNTS ==');
  for (const role of Object.keys(accounts)) {
    const a = accounts[role];
    const r = await api('POST', '/auth/register', null, a);
    const okReg = r.status === 201 || r.status === 200;
    step(`reg-${role}`, `register ${role}`, r.status,
      okReg ? a.email : r.text.slice(0, 90).replace(/\s+/g, ' '), okReg);

    const l = await api('POST', '/auth/login', null, { email: a.email, password: a.password, role });
    const token = l.json?.token || l.json?.data?.token;
    if (token) tokens[role] = token;
    step(`login-${role}`, `login ${role}`, l.status,
      token ? `token=${String(token).slice(0, 8)}…` : l.text.slice(0, 90).replace(/\s+/g, ' '),
      !!token);
  }

  const me = await api('GET', '/auth/me', 'FARMER');
  step('me', 'GET /auth/me (farmer)', me.status, `role=${me.json?.role}`, me.json?.role === 'FARMER');

  // ------------------------------------------------------- farmer: produce
  console.log('\n== FARMER: CREATE PRODUCE ==');
  const create = await api('POST', '/farmer/produce', 'FARMER', {
    cropName: `FlowOnion${STAMP}`,
    quantity: 120,
    expectedPrice: 1450,
    unit: 'qtl',
    location: 'Nashik',
    qualityGrade: 'A',
  });
  const listing = unwrap(create.json);
  const listingId = listing?.id;
  step('produce', 'POST /farmer/produce', create.status,
    listingId ? `id=${listingId}` : create.text.slice(0, 110).replace(/\s+/g, ' '), !!listingId);
  state.listingId = listingId;

  const publish = await api('POST', `/farmer/produce/${listingId}/publish`, 'FARMER', {});
  step('publish', 'POST /farmer/produce/:id/publish', publish.status,
    publish.text.slice(0, 110).replace(/\s+/g, ' '));

  const myProduce = await api('GET', '/farmer/produce', 'FARMER');
  const myList = unwrap(myProduce.json);
  const mine = Array.isArray(myList) ? myList.find((p) => p.id === listingId) : null;
  step('produce-list', 'GET /farmer/produce contains it', myProduce.status,
    mine ? `status=${mine.status}` : 'not found in own listing', !!mine);

  // ------------------------------------------------ buyer: discover + order
  console.log('\n== BUYER: DISCOVER + ORDER ==');
  const market = await api('GET', '/marketplace', 'BUYER');
  const mkt = unwrap(market.json);
  const mktList = Array.isArray(mkt) ? mkt : (mkt?.listings ?? mkt?.produce ?? mkt?.items ?? []);
  step('marketplace', 'GET /marketplace', market.status, `${mktList.length} listings`);
  const found = mktList.find((l) => l.id === listingId);
  step('marketplace-find', 'buyer sees the new listing', market.status,
    found ? 'found' : 'NOT VISIBLE to buyer', !!found);

  const order = await api('POST', '/orders', 'BUYER', {
    produceId: listingId,
    quantity: 20,
    deliveryLocation: 'Pune',
    deliveryAddress: '12 Market Rd, Pune',
    notes: 'flow test',
  });
  const orderObj = unwrap(order.json);
  const orderId = orderObj?.id || orderObj?.order?.id;
  step('place-order', 'POST /orders (buyer places order)', order.status,
    orderId ? `id=${orderId} num=${orderObj?.orderNumber ?? '-'}` : order.text.slice(0, 130).replace(/\s+/g, ' '),
    !!orderId);
  state.orderId = orderId;

  const buyerOrders = await api('GET', '/orders', 'BUYER');
  const bo = unwrap(buyerOrders.json);
  const boList = Array.isArray(bo) ? bo : (bo?.orders ?? bo?.listings ?? []);
  const seenByBuyer = boList.some((o) => (o.id || o.order?.id) === orderId);
  step('buyer-orders', 'GET /orders shows it to the buyer', buyerOrders.status,
    `${boList.length} orders, ${seenByBuyer ? 'present' : 'MISSING'}`, seenByBuyer);

  // ------------------------------------------------------------------ pay
  console.log('\n== PAYMENT / ESCROW ==');
  const pay = await api('POST', `/orders/${orderId}/pay`, 'BUYER', { method: 'UPI' });
  step('order-pay', 'POST /orders/:id/pay', pay.status, pay.text.slice(0, 110).replace(/\s+/g, ' '));

  const initiate = await api('POST', `/payments/${orderId}/initiate`, 'BUYER', { method: 'UPI' });
  step('pay-initiate', 'POST /payments/:id/initiate', initiate.status, initiate.text.slice(0, 110).replace(/\s+/g, ' '));

  const hold = await api('POST', `/escrow/${orderId}/hold`, 'BUYER', {});
  step('escrow-hold', 'POST /escrow/:id/hold', hold.status, hold.text.slice(0, 110).replace(/\s+/g, ' '));

  const escrow = await api('GET', `/escrow/${orderId}`, 'BUYER');
  const esc = unwrap(escrow.json);
  step('escrow-get', 'GET /escrow/:id', escrow.status,
    esc ? `status=${esc.status} amount=${esc.amount ?? esc.totalAmount ?? '-'}` : escrow.text.slice(0, 110).replace(/\s+/g, ' '),
    escrow.status < 400 && !!esc);

  const afterPay = await api('GET', `/orders/${orderId}`, 'BUYER');
  const afterPayObj = unwrap(afterPay.json);
  step('order-after-pay', 'order reflects payment', afterPay.status,
    `status=${afterPayObj?.status} paymentStatus=${afterPayObj?.paymentStatus}`);

  // ------------------------------------------------- farmer: fulfil order
  console.log('\n== FARMER: FULFIL ==');
  const fOrders = await api('GET', '/farmer/orders', 'FARMER');
  const fo = unwrap(fOrders.json);
  const foList = Array.isArray(fo) ? fo : (fo?.orders ?? []);
  const seenByFarmer = foList.some((o) => (o.id || o.order?.id) === orderId);
  step('farmer-orders', 'GET /farmer/orders shows it to the farmer', fOrders.status,
    `${foList.length} orders, ${seenByFarmer ? 'present' : 'MISSING'}`, seenByFarmer);

  const accept = await api('POST', `/farmer/orders/${orderId}/accept`, 'FARMER', {});
  step('farmer-accept', 'POST /farmer/orders/:id/accept', accept.status, accept.text.slice(0, 110).replace(/\s+/g, ' '));

  const ship = await api('POST', `/farmer/orders/${orderId}/ship`, 'FARMER', { trackingNumber: 'TRK123' });
  step('farmer-ship', 'POST /farmer/orders/:id/ship', ship.status, ship.text.slice(0, 110).replace(/\s+/g, ' '));

  // --------------------------------------------------- buyer: confirm + settle
  console.log('\n== DELIVERY + SETTLEMENT ==');
  const confirm = await api('POST', `/orders/${orderId}/confirm-delivery`, 'BUYER', {});
  step('confirm-delivery', 'POST /orders/:id/confirm-delivery', confirm.status, confirm.text.slice(0, 110).replace(/\s+/g, ' '));

  const verify = await api('POST', `/escrow/${orderId}/verify-delivery`, 'BUYER', {});
  step('verify-delivery', 'POST /escrow/:id/verify-delivery', verify.status, verify.text.slice(0, 110).replace(/\s+/g, ' '));

  const release = await api('POST', `/escrow/${orderId}/release`, 'BUYER', {});
  step('release', 'POST /escrow/:id/release', release.status, release.text.slice(0, 110).replace(/\s+/g, ' '));

  const finalOrder = await api('GET', `/orders/${orderId}`, 'BUYER');
  const finalObj = unwrap(finalOrder.json);
  step('order-final', 'order reaches a terminal state', finalOrder.status,
    `status=${finalObj?.status} paymentStatus=${finalObj?.paymentStatus}`);

  // ------------------------------------------------------------ read models
  console.log('\n== READ MODELS (what the dashboards render) ==');
  for (const [label, path, role] of [
    ['buyer payments', '/payments', 'BUYER'],
    ['farmer payments', '/farmer/payments', 'FARMER'],
    ['fpo orders', '/fpo/orders', 'FPO'],
    ['dashboard', '/dashboard', 'BUYER'],
    ['buyer marketplace', '/buyer/marketplace', 'BUYER'],
    ['notifications', '/notifications', 'BUYER'],
  ]) {
    const r = await api('GET', path, role);
    const u = unwrap(r.json);
    const n = Array.isArray(u) ? u.length : (u?.list?.length ?? u?.items?.length ?? (u ? 'obj' : 'null'));
    step(`read-${label}`, `GET ${path} (${role})`, r.status, `${n}`);
  }

  // ------------------------------------------------------------------ report
  const failed = results.filter((r) => !r.passed);
  console.log(`\n=== FULL FLOW: ${results.length} steps | PASS ${results.length - failed.length} | FAIL ${failed.length} ===`);
  if (failed.length) {
    console.log('\n--- BROKEN ---');
    for (const f of failed) console.log(`  step ${f.n}  ${f.label}  [${f.status}]  ${f.note}`);
  }
  return failed.length;
}

main()
  .then((n) => { process.exitCode = n > 0 ? 1 : 0; })
  .catch((e) => { console.error('FLOW ERROR:', e.message, '\n', e.stack); process.exitCode = 1; });
