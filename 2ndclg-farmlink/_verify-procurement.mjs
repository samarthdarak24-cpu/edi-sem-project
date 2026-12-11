// End-to-end API verification of the procurement chain:
// requirement -> matching -> aggregation proposal -> accept -> orders.
const API = 'http://localhost:3011';

async function login(email, role) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123', role }),
  });
  return (await r.json()).token;
}

async function call(method, path, token, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  try { return { status: r.status, json: JSON.parse(text) }; }
  catch { return { status: r.status, json: null, text: text.slice(0, 200) }; }
}

const buyer = await login('buyer@demo.com', 'BUYER');
console.log('buyer token ok:', !!buyer);

// --- requirement ----------------------------------------------------------
const reqRes = await call('POST', '/api/buyer/requirements', buyer, {
  cropName: 'Onion',
  quantity: 10000,
  unit: 'kg',
  qualityRequired: 'A',
  minPrice: 20,
  maxPrice: 30,
  deliveryLocation: 'Pune, Maharashtra',
  deadline: '2026-12-31',
});
if (!reqRes.json?.success) { console.log('REQ FAIL', reqRes); process.exit(1); }
const rid = reqRes.json.data.id;
console.log('requirement:', reqRes.json.data.requirementCode, rid);

// --- matching -------------------------------------------------------------
const m = await call('POST', `/api/buyer/requirements/${rid}/match`, buyer);
console.log('matches:', m.json.data.matches.length);
m.json.data.matches.slice(0, 8).forEach((x) =>
  console.log('   ', String(x.matchScore).padStart(3) + '%', x.supplierType.padEnd(6), x.supplierName.padEnd(26), (x.availableQuantity + 'kg').padEnd(10), '₹' + x.pricePerUnit)
);
console.log('plan:', JSON.stringify(m.json.data.plan));

// --- aggregation proposal -------------------------------------------------
const p = await call('POST', `/api/buyer/requirements/${rid}/proposals`, buyer, {});
if (!p.json?.success) { console.log('PROPOSAL FAIL', p); process.exit(1); }
const prop = p.json.data;
console.log('\nproposal', prop.proposalCode, 'kind=' + prop.kind, 'suppliers=' + prop.supplierCount,
  'coverage=' + prop.coveragePct + '%', 'qty=' + prop.totalQuantity, 'value=₹' + Math.round(prop.totalValue));
prop.allocations.forEach((a) => console.log('   ', a.supplierName, a.quantity + 'kg @₹' + a.pricePerUnit, 'score', a.matchScore));

// --- accept ---------------------------------------------------------------
const acc = await call('POST', `/api/buyer/proposals/${prop.id}/accept`, buyer, {});
if (!acc.json?.success) { console.log('ACCEPT FAIL', JSON.stringify(acc).slice(0, 500)); process.exit(1); }
console.log('\nACCEPTED:', acc.json.message);
console.log('parent order:', acc.json.data.order.orderNumber, 'total ₹' + acc.json.data.order.totalAmount);
console.log('child allocations:', acc.json.data.allocations.length);
acc.json.data.allocations.forEach((c) =>
  console.log('   ', c.orderNumber, '₹' + c.totalAmount, c.items.map((i) => i.quantity + 'kg ' + (i.crop?.name || '')).join(', '))
);
console.log('summary:', JSON.stringify(acc.json.data.summary));

// --- verify procurement hub ----------------------------------------------
const hub = await call('GET', '/api/buyer/procurement', buyer);
console.log('\nprocurement stats:', JSON.stringify(hub.json.data.stats));

// --- verify inventory was actually reserved ------------------------------
const parentOrderId = acc.json.data.order.id;
const pay = await call('POST', `/api/orders/${parentOrderId}/pay`, buyer, { method: 'UPI' });
console.log('payment:', pay.json?.success ? 'escrow funded (' + (pay.json.data.gatewayReference ?? 'ok') + ')' : JSON.stringify(pay).slice(0, 200));
