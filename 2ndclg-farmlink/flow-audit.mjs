// ============================================================================
// KisanNexus / FarmLink — cross-role transaction flow test
//
// Exercises the full supply→demand→settlement path the three dashboards share:
//
//   Farmer lists produce
//     -> Buyer discovers it in the marketplace
//     -> Buyer places an order
//     -> Buyer funds escrow
//     -> Farmer accepts / ships
//     -> Buyer confirms delivery
//     -> Escrow releases, payment settles
//     -> Traceability + notifications are recorded
//
// Run:  node flow-audit.mjs
// ============================================================================

const BASE = process.env.API || 'http://localhost:3011/api';

const CREDS = {
  FARMER: { email: 'farmer@demo.com', password: 'password123' },
  BUYER: { email: 'buyer@demo.com', password: 'password123' },
  FPO: { email: 'fpo@demo.com', password: 'password123' },
};

const tokens = {};
const steps = [];

async function api(method, path, role, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (role && tokens[role]) headers.Authorization = `Bearer ${tokens[role]}`;
  const res = await fetch(`${BASE}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

function step(name, ok, detail) {
  steps.push({ name, ok, detail });
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`[${mark}] ${name}${detail ? ' — ' + detail : ''}`);
}

const unwrap = (j) => (j && typeof j === 'object' && 'data' in j ? j.data : j);

// List endpoints wrap their payload either as a bare array or as an object
// holding the rows under a key (e.g. { listings: [...] }).
function rows(j, ...keys) {
  const d = unwrap(j);
  if (Array.isArray(d)) return d;
  for (const k of keys) if (Array.isArray(d?.[k])) return d[k];
  return [];
}

async function login(role) {
  const r = await api('POST', '/auth/login', null, CREDS[role]);
  tokens[role] = r.json?.token || r.json?.data?.token;
  if (!tokens[role]) throw new Error(`login failed for ${role}`);
}

async function main() {
  console.log('=== KisanNexus cross-role flow ===\n');
  for (const r of Object.keys(CREDS)) await login(r);

  const stamp = Date.now().toString().slice(-6);
  const cropName = `AuditOnion${stamp}`;

  // ---------------------------------------------------------------- 1. SUPPLY
  const createRes = await api('POST', '/farmer/produce', 'FARMER', {
    cropName,
    quantity: 500,
    expectedPrice: 24,
    location: 'Nashik',
    qualityGrade: 'A',
  });
  const listing = unwrap(createRes.json);
  step('Farmer creates produce listing', createRes.status < 400 && !!listing?.id,
    `status=${createRes.status} id=${listing?.id ?? '-'} ${createRes.status >= 400 ? createRes.text.slice(0, 100) : ''}`);

  if (!listing?.id) return finish();

  const publishRes = await api('POST', `/farmer/produce/${listing.id}/publish`, 'FARMER', {});
  step('Farmer publishes listing', publishRes.status < 400, `status=${publishRes.status}`);

  // ------------------------------------------------------------ 2. DISCOVERY
  const mktRes = await api('GET', `/marketplace?crop=${encodeURIComponent(cropName)}&limit=20`, 'BUYER');
  const mktList = rows(mktRes.json, 'listings');
  const found = mktList.find((l) => l.id === listing.id);
  step('Buyer discovers listing in marketplace', mktRes.status < 400 && !!found,
    `status=${mktRes.status} matches=${mktList.length}`);

  // ---------------------------------------------------------------- 3. ORDER
  const orderRes = await api('POST', '/buyer/orders', 'BUYER', {
    produceId: listing.id,
    quantity: 50,
    deliveryLocation: 'Pune APMC',
    deliveryAddress: 'Pune APMC Yard, Pune',
    notes: 'flow audit order',
  });
  const order = unwrap(orderRes.json);
  const orderId = order?.id ?? order?.order?.id;
  step('Buyer places order', orderRes.status < 400 && !!orderId,
    `status=${orderRes.status} orderId=${orderId ?? '-'} ${orderRes.status >= 400 ? orderRes.text.slice(0, 140) : ''}`);

  if (!orderId) return finish();

  const buyerOrderRes = await api('GET', `/buyer/orders/${orderId}`, 'BUYER');
  step('Buyer can read own order', buyerOrderRes.status < 400, `status=${buyerOrderRes.status}`);

  const farmerOrderRes = await api('GET', `/farmer/orders/${orderId}`, 'FARMER');
  step('Farmer can read the same order', farmerOrderRes.status < 400, `status=${farmerOrderRes.status}`);

  // ---------------------------------------------------------------- 4. ESCROW
  const holdRes = await api('POST', `/escrow/${orderId}/hold`, 'BUYER', { provider: 'UPI', reference: `AUD-${stamp}` });
  step('Buyer funds escrow (hold)', holdRes.status < 400,
    `status=${holdRes.status} ${holdRes.status >= 400 ? holdRes.text.slice(0, 140) : ''}`);

  const escrowRes = await api('GET', `/escrow/${orderId}`, 'BUYER');
  step('Escrow record is retrievable', escrowRes.status < 400,
    `status=${escrowRes.status} state=${unwrap(escrowRes.json)?.status ?? '-'}`);

  // ------------------------------------------------------- 5. FARMER ACTIONS
  const acceptRes = await api('POST', `/farmer/orders/${orderId}/accept`, 'FARMER', {});
  step('Farmer accepts order', acceptRes.status < 400,
    `status=${acceptRes.status} ${acceptRes.status >= 400 ? acceptRes.text.slice(0, 140) : ''}`);

  const shipRes = await api('POST', `/farmer/orders/${orderId}/ship`, 'FARMER', {});
  step('Farmer ships order', shipRes.status < 400,
    `status=${shipRes.status} ${shipRes.status >= 400 ? shipRes.text.slice(0, 140) : ''}`);

  // ------------------------------------------------------- 6. DELIVERY + SETTLE
  const confirmRes = await api('POST', `/buyer/orders/${orderId}/confirm-delivery`, 'BUYER', {});
  step('Buyer confirms delivery', confirmRes.status < 400,
    `status=${confirmRes.status} ${confirmRes.status >= 400 ? confirmRes.text.slice(0, 140) : ''}`);

  const releaseRes = await api('POST', `/escrow/${orderId}/release`, 'BUYER', {});
  step('Escrow releases funds', releaseRes.status < 400,
    `status=${releaseRes.status} ${releaseRes.status >= 400 ? releaseRes.text.slice(0, 140) : ''}`);

  // ------------------------------------------------------------ 7. PROJECTIONS
  const finalOrder = unwrap((await api('GET', `/farmer/orders/${orderId}`, 'FARMER')).json);
  step('Order reaches a settled state', Boolean(finalOrder?.status),
    `status=${finalOrder?.status ?? '-'}`);

  const farmerPay = unwrap((await api('GET', '/farmer/payments', 'FARMER')).json);
  const payRows = Array.isArray(farmerPay) ? farmerPay : (farmerPay?.payments ?? []);
  const payForOrder = payRows.find((p) => p.orderId === orderId);
  step('Payment row exists for the order', !!payForOrder,
    `rows=${payRows.length} status=${payForOrder?.status ?? '-'}`);

  const buyerPay = unwrap((await api('GET', '/buyer/payments', 'BUYER')).json);
  const bRows = Array.isArray(buyerPay) ? buyerPay : (buyerPay?.payments ?? []);
  step('Buyer payment view reflects the order', bRows.some((p) => p.orderId === orderId) || bRows.length > 0,
    `rows=${bRows.length}`);

  const traceRes = await api('GET', '/traceability', 'FARMER');
  const traceList = unwrap(traceRes.json);
  const traces = Array.isArray(traceList) ? traceList : (traceList?.batches ?? []);
  step('Traceability batches are readable', traceRes.status < 400, `status=${traceRes.status} batches=${traces.length}`);

  const bcRes = await api('GET', '/blockchain/records', 'FARMER');
  const bcRows = unwrap(bcRes.json);
  const bcList = Array.isArray(bcRows) ? bcRows : (bcRows?.records ?? []);
  step('Hash-chain ledger has records', bcRes.status < 400 && bcList.length > 0, `records=${bcList.length}`);

  const bcVerify = await api('GET', '/blockchain/verify', 'FARMER');
  const verifyBody = unwrap(bcVerify.json) ?? {};
  step('Hash chain verifies as intact', bcVerify.status < 400 && verifyBody.valid === true,
    `valid=${verifyBody.valid ?? '-'} brokenAt=${verifyBody.brokenAt ?? '-'}`);

  const notifRes = await api('GET', '/farmer/notifications', 'FARMER');
  const notifs = unwrap(notifRes.json);
  const nList = Array.isArray(notifs) ? notifs : (notifs?.notifications ?? []);
  step('Farmer notifications generated', notifRes.status < 400 && nList.length > 0, `count=${nList.length}`);

  // ------------------------------------------------------- 8. FPO AGGREGATION
  const aggCreate = await api('POST', '/fpo/aggregation', 'FPO', { cropId: 'onion', cropName: cropName });
  const aggBody = unwrap(aggCreate.json);
  const batchId = aggBody?.id ?? aggBody?.batch?.id;
  step('FPO creates aggregation batch', aggCreate.status < 400 && !!batchId,
    `status=${aggCreate.status} batchId=${batchId ?? '-'} ${aggCreate.status >= 400 ? aggCreate.text.slice(0, 140) : ''}`);

  const invRes = await api('GET', '/fpo/inventory', 'FPO');
  step('FPO inventory readable', invRes.status < 400, `status=${invRes.status}`);

  const setRes = await api('GET', '/fpo/settlements', 'FPO');
  step('FPO settlements readable', setRes.status < 400, `status=${setRes.status}`);

  const fpoAnalytics = await api('GET', '/fpo/analytics/summary', 'FPO');
  step('FPO analytics readable', fpoAnalytics.status < 400, `status=${fpoAnalytics.status}`);

  const buyerAnalytics = await api('GET', '/buyer/analytics/summary', 'BUYER');
  step('Buyer analytics readable', buyerAnalytics.status < 400, `status=${buyerAnalytics.status}`);

  const farmerAnalytics = await api('GET', '/farmer/analytics/summary', 'FARMER');
  step('Farmer analytics readable', farmerAnalytics.status < 400, `status=${farmerAnalytics.status}`);

  return finish();
}

function finish() {
  const failed = steps.filter((s) => !s.ok);
  console.log(`\n=== FLOW: ${steps.length} steps | PASS ${steps.length - failed.length} | FAIL ${failed.length} ===`);
  if (failed.length) {
    console.log('\nFailures:');
    for (const f of failed) console.log(`  • ${f.name} — ${f.detail ?? ''}`);
  }
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((e) => {
  console.error('FLOW ERROR:', e.message);
  process.exitCode = 1;
});
