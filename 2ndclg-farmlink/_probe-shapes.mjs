// Probes the real API response shapes needed to build the missing routed pages.
const API = 'http://localhost:3011';

async function login(email, role) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo123', role }),
  });
  return r.json();
}

const shape = (v, depth = 1) => {
  if (Array.isArray(v)) return v.length ? `[${v.length} x ${shape(v[0], depth)}]` : '[]';
  if (v && typeof v === 'object') {
    if (depth > 1) return '{...}';
    return `{ ${Object.keys(v).slice(0, 20).join(', ')} }`;
  }
  return typeof v;
};

async function probe(token, path, label) {
  try {
    const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = text.slice(0, 120); }
    const data = body?.data ?? body;
    console.log(`\n### ${label}  ${r.status}  ${path}`);
    console.log('  top:', shape(body));
    console.log('  data:', shape(data));
    if (Array.isArray(data) && data[0]) console.log('  item0:', JSON.stringify(data[0]).slice(0, 400));
    else if (data && typeof data === 'object' && !Array.isArray(data)) {
      for (const k of Object.keys(data).slice(0, 12)) {
        console.log(`   .${k}:`, shape(data[k]));
      }
    }
  } catch (e) { console.log(`\n### ${label} FAILED ${e.message}`); }
}

const farmer = await login('farmer@demo.com', 'FARMER');
const fpo = await login('fpo@demo.com', 'FPO');
const buyer = await login('buyer@demo.com', 'BUYER');
const admin = await login('admin@demo.com', 'ADMIN');

console.log('tokens ok:', !!farmer.token, !!fpo.token, !!buyer.token, !!admin.token);
console.log('buyerId=', buyer.buyerId, 'farmerId=', farmer.farmerId);

await probe(fpo.token, '/api/fpo/aggregation', 'FPO aggregation (lots)');
await probe(fpo.token, '/api/fpo/inventory', 'FPO inventory');
await probe(fpo.token, '/api/fpo/settlements', 'FPO settlements');
await probe(fpo.token, '/api/fpo/analytics/summary', 'FPO analytics');
await probe(fpo.token, '/api/requirements/open', 'Open requirements board');
await probe(fpo.token, '/api/traceability/my-batches', 'Trace my batches');
await probe(fpo.token, '/api/quality/scans', 'Quality scans');

await probe(buyer.token, '/api/buyer/requirements', 'Buyer requirements');
await probe(buyer.token, '/api/buyer/procurement', 'Buyer procurement hub');
await probe(buyer.token, '/api/buyer/orders', 'Buyer orders');
await probe(buyer.token, '/api/buyer/analytics/summary', 'Buyer analytics');
await probe(buyer.token, '/api/buyer/escrow-summary-probe-not-real', 'neg control');

const reqs = await (await fetch(`${API}/api/buyer/requirements`, { headers: { Authorization: `Bearer ${buyer.token}` } })).json();
const rid = (reqs?.data ?? reqs)?.[0]?.id ?? (reqs?.data ?? reqs)?.requirements?.[0]?.id;
console.log('\n>>> first requirement id =', rid);
if (rid) {
  await probe(buyer.token, `/api/buyer/requirements/${rid}`, 'Requirement detail');
  await probe(buyer.token, `/api/buyer/requirements/${rid}/matches`, 'Requirement matches');
  await probe(buyer.token, `/api/buyer/requirements/${rid}/proposals`, 'Requirement proposals');
}

await probe(admin.token, '/api/admin/overview', 'Admin overview');
await probe(admin.token, '/api/admin/verify/farmers', 'Admin pending verifications');
await probe(admin.token, '/api/admin/settlements', 'Admin settlements');
await probe(admin.token, '/api/escrow/PLACEHOLDER', 'escrow neg control');
await probe(admin.token, '/api/disputes', 'Disputes');
await probe(admin.token, '/api/blockchain/records', 'Blockchain records');
await probe(admin.token, '/api/blockchain/verify', 'Blockchain verify chain');
await probe(admin.token, '/api/payments', 'Payments (platform)');

const orders = await (await fetch(`${API}/api/buyer/orders`, { headers: { Authorization: `Bearer ${buyer.token}` } })).json();
const list = (orders?.data ?? orders)?.orders ?? (orders?.data ?? orders);
const oid = Array.isArray(list) ? list[0]?.id : undefined;
console.log('\n>>> first buyer order id =', oid);
if (oid) {
  await probe(buyer.token, `/api/buyer/orders/${oid}`, 'Buyer order detail');
  await probe(buyer.token, `/api/escrow/${oid}`, 'Escrow for order');
  await probe(buyer.token, `/api/blockchain/orders/${oid}/events`, 'Blockchain order events');
}

await probe(admin.token, '/api/logistics/dashboard', 'Logistics dashboard');
await probe(admin.token, '/api/logistics/shipments', 'Logistics shipments');
await probe(admin.token, '/api/logistics/vehicles', 'Logistics vehicles');
await probe(admin.token, '/api/mandi/prices', 'Mandi prices');
