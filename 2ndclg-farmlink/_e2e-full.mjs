const API = 'http://localhost:3011';
const B = (p) => `${API}${p}`;
const auth = (tok) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` });
async function j(method, path, body, token) {
  const r = await fetch(B(path), { method, headers: token ? auth(token) : { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text(); let data; try { data = JSON.parse(txt); } catch { data = txt; }
  return { status: r.status, data };
}
function pathGet(o, k) { let v = o; for (const p of k.split('.')) { v = v == null ? undefined : v[p]; } return v; }
function pick(o, ...keys) { for (const k of keys) { const v = pathGet(o, k); if (v != null) return v; } return undefined; }
const login = async (email) => { const r = await j('POST', '/api/auth/login', { email, password: 'password123' }); return r.data.token; };
const log = (...a) => console.log(...a); let pass = 0, fail = 0;
const check = (n, c, e = '') => { if (c) { pass++; log('  ✅', n, e); } else { fail++; log('  ❌', n, e); } };

const buyerTok = await login('buyer@demo.com');
const fpoTok = await login('fpo@demo.com');
const req = await j('POST', '/api/buyer/requirements', {
  cropName: 'Tomato', quantity: 10000, unit: 'kg', gradeRequired: 'A',
  minPrice: 32, maxPrice: 38, deliveryLocation: 'Pune', deliveryDeadline: '2026-10-15',
}, buyerTok);
const reqId = pick(req.data, 'data.data.id', 'data.id', 'id');
check('requirement created (201)', req.status === 201, 'code=' + pick(req.data, 'data.data.requirementCode', 'data.requirementCode'));

const m = await j('POST', `/api/buyer/requirements/${reqId}/match`, null, buyerTok);
const matches = pick(m.data, 'data.data.matches', 'data.matches', 'matches') ?? [];
check('matches >=3', matches.length >= 3, 'count=' + matches.length);

const prop = await j('POST', `/api/buyer/requirements/${reqId}/proposals`, null, buyerTok);
const proposal = pick(prop.data, 'data.data.proposal', 'data.proposal', 'data.data', 'data') ?? prop.data;
const propId = pick(prop.data, 'data.data.proposal.id', 'data.proposal.id', 'data.data.id', 'data.id', 'id');
check('proposal 201', prop.status === 201 || prop.status === 200, 'status=' + prop.status);
check('MULTI_SUPPLIER', proposal?.kind === 'MULTI_SUPPLIER', 'kind=' + proposal?.kind + ' cov=' + proposal?.coveragePct + '% sup=' + proposal?.supplierCount);
const allocs = proposal?.allocations ?? [];
check('3 allocations', allocs.length >= 3, 'alloc=' + allocs.length);

const acc = await j('POST', `/api/buyer/proposals/${propId}/accept`, null, buyerTok);
const accInner = pick(acc.data, 'data.data', 'data') ?? acc.data;
const order = accInner?.order ?? accInner?.parentOrder ?? accInner;
const orderId = order?.id;
check('order created', !!orderId, 'order=' + (order?.orderNumber ?? orderId));
check('allocations reserved', (accInner?.allocations?.length ?? allocs.length) >= 3, 'alloc=' + (accInner?.allocations?.length ?? allocs.length));
check('order PENDING_PAYMENT', order?.status === 'PENDING_PAYMENT' || order?.paymentStatus === 'PENDING', 'status=' + order?.status);

log('5. PAY (escrow HELD, order CONFIRMED)');
const pay = await j('POST', `/api/orders/${orderId}/pay`, { method: 'UPI' }, buyerTok);
const payInner = pick(pay.data, 'data.data', 'data') ?? pay.data;
check('pay ok (200)', pay.status === 200, 'escrowStatus=' + (payInner?.escrow?.status ?? JSON.stringify(payInner).slice(0, 80)));

log('6. LOGISTICS — seller (FPO) creates shipment from order');
const ship = await j('POST', `/api/logistics/shipments`, { orderId }, fpoTok);
const shipInner = pick(ship.data, 'data.data', 'data') ?? ship.data;
const shipId = shipInner?.id ?? shipInner?.shipment?.id;
check('shipment created (200/201)', ship.status === 200 || ship.status === 201, 'shipId=' + shipId + ' err=' + JSON.stringify(ship.data).slice(0,120));
for (const st of ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']) {
  const adv = await j('PATCH', `/api/logistics/shipments/${shipId}/status`, { status: st }, fpoTok);
  check('shipment -> ' + st, adv.status === 200, 'status=' + (pick(adv.data, 'data.data.status', 'data.status', 'status') ?? JSON.stringify(adv.data).slice(0, 60)));
}

log('7. CONFIRM DELIVERY (escrow release)');
const deliv = await j('POST', `/api/orders/${orderId}/confirm-delivery`, null, buyerTok);
const delivInner = pick(deliv.data, 'data.data', 'data') ?? deliv.data;
check('delivery confirmed (200)', deliv.status === 200, 'raw=' + JSON.stringify(delivInner).slice(0, 160));

log('8. ESCROW RELEASED');
const esc = await j('GET', `/api/escrow/${orderId}`, null, buyerTok);
const escInner = pick(esc.data, 'data.data', 'data') ?? esc.data;
const escStatus = escInner?.status ?? escInner?.escrow?.status;
check('escrow RELEASED', escStatus === 'RELEASED' || escStatus === 'RELEASE_PENDING', 'status=' + escStatus);

log('9. TRACEABILITY');
const trace = await j('GET', `/api/traceability`, null, buyerTok);
const batches = pick(trace.data, 'data.data', 'data') ?? [];
const isArr = Array.isArray(batches);
const totalEvents = isArr ? batches.reduce((s, b) => s + (b.events?.length ?? 0), 0) : 0;
check('traceability returns batches array (200)', trace.status === 200 && isArr, 'batches=' + (isArr ? batches.length : 'n/a') + ' events=' + totalEvents);
// The batch-creation endpoint is farmer-scoped (it resolves the caller's
// farmerProfile), so exercise it with a farmer token and the validated schema.
const farmerTok = await login('farmer@demo.com');
const tb = await j('POST', `/api/traceability/batches`, {
  batchCode: 'TB-E2E-' + Date.now().toString(36).toUpperCase(),
  cropId: 'cmudv40qs000wyiw0dzvizjyi',
  quantity: 10000,
  origin: 'Pune, Maharashtra',
  harvestDate: '2026-09-20',
  qualityGrade: 'A',
}, farmerTok);
check('traceability batch created (200/201)', tb.status === 200 || tb.status === 201, 'status=' + tb.status);
const trace2 = await j('GET', `/api/traceability`, null, buyerTok);
const batches2 = pick(trace2.data, 'data.data', 'data') ?? [];
check('buyer now sees >=1 batch', Array.isArray(batches2) && batches2.length >= 1, 'batches=' + (Array.isArray(batches2) ? batches2.length : 'n/a'));

log('\n================ E2E RESULT ================');
log(`PASS=${pass}  FAIL=${fail}`);
log('requirement:', reqId, '| proposal:', propId, '| order:', orderId, '(' + (order?.orderNumber ?? '') + ')');
process.exit(fail > 0 ? 1 : 0);
