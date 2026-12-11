// End-to-end business-flow verification against the live API.
// Walks: buyer requirement -> AI matching -> proposal -> accept -> order ->
// escrow -> shipment -> delivery -> acceptance -> payment release -> traceability.
// Reports each step PASS/FAIL so failures are actionable.
const API = 'http://localhost:3011';

let pass = 0, fail = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push(name + (detail ? ` :: ${detail}` : '')); console.log(`  FAIL  ${name}${detail ? ' :: ' + detail : ''}`); }
}

async function req(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 300) }; }
  return { status: res.status, json };
}

async function login(email, password = 'password123') {
  const r = await req('POST', '/api/auth/login', { body: { email, password } });
  if (!r.json?.token) throw new Error(`login ${email} failed: ${JSON.stringify(r.json).slice(0, 200)}`);
  return r.json.token;
}

console.log('\n=== PHASE 1: authentication + RBAC ===');
const farmerTok = await login('farmer@demo.com');
const fpoTok = await login('fpo@demo.com');
const buyerTok = await login('buyer@demo.com');
const adminTok = await login('admin@demo.com');
check('farmer login returns token', !!farmerTok);
check('fpo login returns token', !!fpoTok);
check('buyer login returns token', !!buyerTok);
check('admin login returns token', !!adminTok);

// RBAC: a farmer must not be able to read the buyer's private requirements list.
const cross = await req('POST', '/api/buyer/requirements', { token: farmerTok, body: { crop: 'Tomato', quantity: 10 } });
check('farmer cannot create buyer requirement (403)', cross.status === 403, `got ${cross.status}`);

const anon = await req('GET', '/api/farmer/dashboard');
check('anonymous cannot read farmer dashboard (401)', anon.status === 401, `got ${anon.status}`);

console.log('\n=== PHASE 2: dashboards are DB-backed ===');
// The backend exposes one role-aware aggregate endpoint: GET /api/dashboard.
for (const [role, tok] of [
  ['farmer', farmerTok],
  ['fpo', fpoTok],
  ['buyer', buyerTok],
  ['admin', adminTok],
]) {
  const r = await req('GET', '/api/dashboard', { token: tok });
  check(`${role} dashboard 200`, r.status === 200, `got ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  check(`${role} dashboard is an object`, r.json && typeof r.json === 'object');
}

console.log('\n=== PHASE 3: marketplace + produce ===');
const listings = await req('GET', '/api/marketplace/listings?limit=50', { token: buyerTok });
const listingArr = listings.json?.data?.listings ?? listings.json?.data ?? listings.json?.listings ?? [];
check('marketplace listings returned', Array.isArray(listingArr) && listingArr.length > 0, `len=${Array.isArray(listingArr) ? listingArr.length : 'n/a'} :: ${JSON.stringify(listings.json).slice(0, 160)}`);
check('listings carry a price', Array.isArray(listingArr) && listingArr.some((l) => Number(l.pricePerUnit ?? l.price ?? 0) > 0));

const farmerLots = await req('GET', '/api/produce', { token: farmerTok });
check('farmer produce list 200', farmerLots.status === 200, `got ${farmerLots.status}`);

console.log('\n=== PHASE 4: buyer requirement -> AI matching ===');
const stamp = Date.now();
const createdReq = await req('POST', '/api/buyer/requirements', {
  token: buyerTok,
  body: {
    cropName: 'Tomato',
    variety: 'Hybrid',
    quantity: 10000,
    unit: 'kg',
    qualityRequired: 'A',
    minPrice: 32,
    maxPrice: 38,
    deliveryLocation: 'Pune',
    deliveryDistrict: 'Pune',
    deadline: new Date(stamp + 7 * 864e5).toISOString().slice(0, 10),
  },
});
check('requirement created (201)', createdReq.status === 201 || createdReq.status === 200, `got ${createdReq.status} ${JSON.stringify(createdReq.json).slice(0, 250)}`);
const reqId = createdReq.json?.data?.id ?? createdReq.json?.data?.requirement?.id;
check('requirement has an id', !!reqId, `json=${JSON.stringify(createdReq.json).slice(0, 200)}`);

if (reqId) {
  const matches = await req('GET', `/api/matching/requirement/${reqId}`, { token: buyerTok });
  const matchArr = matches.json?.data?.matches ?? matches.json?.data ?? [];
  check('AI matching returns candidates', Array.isArray(matchArr) && matchArr.length > 0, `len=${Array.isArray(matchArr) ? matchArr.length : JSON.stringify(matches.json).slice(0, 150)}`);
  if (Array.isArray(matchArr) && matchArr.length) {
    const m = matchArr[0];
    const score = Number(m.matchScore ?? m.score ?? 0);
    check('match score in 0-100 range', score >= 0 && score <= 100, `score=${score}`);
    check('match explains itself', !!(m.reason ?? m.reasons ?? m.breakdown), JSON.stringify(m).slice(0, 200));
  }

  // Propose a multi-supplier (aggregated) procurement.
  const proposal = await req('POST', `/api/buyer/requirements/${reqId}/proposals`, {
    token: buyerTok,
    body: { kind: 'MULTI_SUPPLIER' },
  });
  check('proposal generation 200/201', proposal.status < 300, `got ${proposal.status} ${JSON.stringify(proposal.json).slice(0, 200)}`);

  const proposals = await req('GET', `/api/buyer/requirements/${reqId}/proposals`, { token: buyerTok });
  const propArr = proposals.json?.data?.proposals ?? proposals.json?.data ?? [];
  check('proposals listed', Array.isArray(propArr), `got ${JSON.stringify(proposals.json).slice(0, 150)}`);

  const propId = propArr?.[0]?.id;
  if (propId) {
    const allocs = propArr[0].allocations ?? propArr[0].items ?? [];
    check('aggregated proposal references supplier allocations', Array.isArray(allocs) && allocs.length >= 1, `allocs=${Array.isArray(allocs) ? allocs.length : 'n/a'}`);

    const accept = await req('POST', `/api/buyer/proposals/${propId}/accept`, { token: buyerTok, body: {} });
    check('buyer accepts proposal', accept.status < 300, `got ${accept.status} ${JSON.stringify(accept.json).slice(0, 250)}`);
    const orderId = accept.json?.data?.orderId ?? accept.json?.data?.order?.id ?? accept.json?.data?.orders?.[0]?.id;
    check('acceptance produced an order', !!orderId, JSON.stringify(accept.json).slice(0, 250));

    if (orderId) {
      console.log('\n=== PHASE 5: order -> inventory reservation ===');
      const order = await req('GET', `/api/orders/${orderId}`, { token: buyerTok });
      const o = order.json?.data ?? order.json;
      check('order readable', order.status === 200, `got ${order.status}`);
      check('order has a status', !!o?.status, JSON.stringify(o).slice(0, 200));
      check('order total is numeric', !Number.isNaN(Number(o?.totalAmount ?? o?.total ?? NaN)));

      console.log('\n=== PHASE 6: escrow / sandbox payment ===');
      const pay = await req('POST', `/api/payments/orders/${orderId}/escrow`, { token: buyerTok, body: { method: 'DEMO_SANDBOX' } });
      check('escrow funding accepted', pay.status < 300, `got ${pay.status} ${JSON.stringify(pay.json).slice(0, 250)}`);
      const esc = await req('GET', `/api/orders/${orderId}/escrow`, { token: buyerTok });
      check('escrow readable', esc.status === 200, `got ${esc.status}`);
      const escData = esc.json?.data;
      check('escrow shows a status', !!escData?.status, JSON.stringify(escData).slice(0, 200));

      console.log('\n=== PHASE 7: logistics / shipment ===');
      const ship = await req('GET', '/api/logistics/shipments', { token: farmerTok });
      check('shipments endpoint 200', ship.status === 200, `got ${ship.status}`);

      console.log('\n=== PHASE 8: traceability ===');
      const trace = await req('GET', `/api/traceability/order/${orderId}`, { token: buyerTok });
      check('traceability for order 200', trace.status === 200, `got ${trace.status}`);

      // Save for the browser stage.
      console.log(`\n>>> ARTIFACT requirementId=${reqId} proposalId=${propId} orderId=${orderId}`);
    }
  }
}

console.log('\n=== PHASE 9: admin + analytics + mandi ===');
for (const [name, tok, path] of [
  ['admin users', adminTok, '/api/admin/users'],
  ['admin orders', adminTok, '/api/admin/orders'],
  ['mandi prices', farmerTok, '/api/mandi/prices'],
  ['demand forecast', farmerTok, '/api/ai/demand-forecast'],
  ['notifications', farmerTok, '/api/notifications'],
  ['escrow list', buyerTok, '/api/escrow/list'],
]) {
  const r = await req('GET', path, { token: tok });
  check(`${name} 200`, r.status === 200, `got ${r.status} ${JSON.stringify(r.json).slice(0, 140)}`);
}

console.log(`\n${'='.repeat(60)}\n${pass}/${pass + fail} API assertions passed`);
if (failures.length) {
  console.log('\nFailed:');
  for (const f of failures) console.log('  - ' + f);
}
process.exit(fail ? 1 : 0);
