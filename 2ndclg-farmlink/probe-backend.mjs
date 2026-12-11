// Comprehensive backend probe for all 3 dashboards
const BASE = (process.env.API_ORIGIN || 'http://localhost:3011') + '/api';

async function login(email, role) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo', role }),
  });
  const j = await r.json();
  return j.token;
}

const results = [];

async function probe(label, method, path, token, body) {
  const url = BASE + path;
  try {
    const opts = { method, headers: {} };
    if (token) opts.headers.Authorization = `Bearer ${token}`;
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const r = await fetch(url, opts);
    const text = await r.text();
    let summary = '';
    try {
      const j = JSON.parse(text);
      if (j && typeof j === 'object') {
        if (j.error) summary = `ERROR: ${j.error}`;
        else if (j.message && j.success === false) summary = `FAIL: ${j.message}`;
        else {
          const d = j.data !== undefined ? j.data : j;
          if (Array.isArray(d)) summary = `array[${d.length}]`;
          else if (d && typeof d === 'object') summary = `keys: ${Object.keys(d).slice(0, 8).join(',')}`;
          else summary = String(d);
        }
      }
    } catch {
      summary = text.slice(0, 100);
    }
    results.push({ ok: r.ok, status: r.status, label, path, summary });
  } catch (e) {
    results.push({ ok: false, status: 'ERR', label, path, summary: e.message });
  }
}

const farmer = await login('farmer@demo.com', 'FARMER');
const buyer = await login('buyer@demo.com', 'BUYER');
const fpo = await login('fpo@demo.com', 'FPO');
const admin = await login('admin@demo.com', 'ADMIN');

console.log('=== FARMER DASHBOARD ===');
await probe('dashboard', 'GET', '/dashboard', farmer);
await probe('farmer profile', 'GET', '/farmer/profile', farmer);
await probe('farms', 'GET', '/farmer/farms', farmer);
await probe('produce', 'GET', '/farmer/produce', farmer);
await probe('orders', 'GET', '/orders', farmer);
await probe('payments', 'GET', '/payments', farmer);
await probe('notifications', 'GET', '/notifications', farmer);
await probe('analytics', 'GET', '/farmer/analytics/summary', farmer);
await probe('ai insights', 'GET', '/ai/insights', farmer);
await probe('demand forecast', 'GET', '/ai/demand-forecast?crop=Tomato', farmer);
await probe('price prediction', 'GET', '/ai/price-prediction?crop=Tomato', farmer);
await probe('quality scans', 'GET', '/quality/scans', farmer);
await probe('my batches', 'GET', '/traceability/my-batches', farmer);
await probe('schemes', 'GET', '/schemes', farmer);
await probe('mandi markets', 'GET', '/mandi/markets', farmer);
await probe('mandi prices', 'GET', '/mandi/prices', farmer);
await probe('mandi summary', 'GET', '/mandi/summary', farmer);
await probe('mandi commodities', 'GET', '/mandi/commodities', farmer);
await probe('mandi states', 'GET', '/mandi/states', farmer);
await probe('weather', 'GET', '/weather?city=Nashik&state=Maharashtra', farmer);
await probe('search', 'GET', '/search?q=tomato', farmer);
await probe('crops', 'GET', '/crops', farmer);
await probe('marketplace', 'GET', '/marketplace/listings', farmer);
await probe('blockchain verify', 'GET', '/blockchain/verify', farmer);
await probe('blockchain records', 'GET', '/blockchain/records', farmer);
await probe('blockchain dashboard', 'GET', '/blockchain/dashboard', farmer);
// GET /escrow/:orderId is 404 when the order has no escrow row, and 200 for a
// funded one — both are correct REST semantics, so assert the 404 explicitly
// rather than treating a missing escrow as a failure.
{
  const r = await fetch(`${BASE}/escrow/nonexistent`, {
    headers: { Authorization: `Bearer ${farmer}` },
  });
  results.push({
    ok: r.status === 404,
    status: r.status,
    label: 'escrow unknown order',
    path: '/escrow/nonexistent',
    summary: r.status === 404 ? 'correctly 404s' : `expected 404, got ${r.status}`,
  });
}
await probe('disputes', 'GET', '/disputes', farmer);

console.log('=== FPO DASHBOARD ===');
await probe('dashboard', 'GET', '/dashboard', fpo);
await probe('fpo profile', 'GET', '/fpo/profile', fpo);
await probe('fpo farmers', 'GET', '/fpo/farmers', fpo);
await probe('fpo inventory', 'GET', '/fpo/inventory', fpo);
await probe('fpo aggregation', 'GET', '/fpo/aggregation', fpo);
await probe('fpo payments', 'GET', '/fpo/payments', fpo);
await probe('fpo settlements', 'GET', '/fpo/settlements', fpo);
await probe('analytics', 'GET', '/fpo/analytics/summary', fpo);
await probe('orders', 'GET', '/orders', fpo);
await probe('notifications', 'GET', '/notifications', fpo);

console.log('=== BUYER DASHBOARD ===');
await probe('dashboard', 'GET', '/dashboard', buyer);
await probe('buyer profile', 'GET', '/buyer/profile', buyer);
await probe('buyer orders', 'GET', '/buyer/orders', buyer);
await probe('orders', 'GET', '/orders', buyer);
await probe('analytics', 'GET', '/buyer/analytics/summary', buyer);
await probe('marketplace', 'GET', '/marketplace/listings', buyer);
await probe('notifications', 'GET', '/notifications', buyer);

console.log('=== ADMIN ===');
await probe('admin overview', 'GET', '/admin/overview', admin);
await probe('admin users', 'GET', '/admin/users', admin);
await probe('admin verify farmers', 'GET', '/admin/verify/farmers', admin);

const width = Math.max(...results.map(r => r.label.length));
console.log('\n' + '='.repeat(110));
for (const r of results) {
  const flag = r.ok ? 'OK  ' : 'FAIL';
  console.log(`${flag} ${String(r.status).padEnd(4)} ${r.label.padEnd(width)}  ${r.path}`);
  if (!r.ok) console.log(`        └─ ${r.summary}`);
}
const failed = results.filter(r => !r.ok);
console.log('='.repeat(110));
console.log(`TOTAL: ${results.length}  PASS: ${results.length - failed.length}  FAIL: ${failed.length}`);
