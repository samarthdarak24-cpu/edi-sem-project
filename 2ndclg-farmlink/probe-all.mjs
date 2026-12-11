// Comprehensive backend probe — all 3 dashboards (+ admin) with role-scoped routes
const BASE = (process.env.API_ORIGIN || 'http://localhost:3011') + '/api';

async function login(email, role) {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo', role }),
  });
  const j = await r.json();
  return { token: j.token, role: j.user?.role };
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
        else if (j.success === false) summary = `FAIL: ${j.message}`;
        else {
          const d = j.data !== undefined ? j.data : j;
          if (Array.isArray(d)) summary = `array[${d.length}]`;
          else if (d && typeof d === 'object') summary = `keys: ${Object.keys(d).slice(0, 7).join(',')}`;
          else summary = String(d);
        }
      }
    } catch {
      summary = text.slice(0, 60).replace(/\n/g, ' ');
    }
    const expected404 = path.includes('nonexistent');
    results.push({ ok: r.ok || (expected404 && r.status === 404), status: r.status, label, path, summary });
  } catch (e) {
    results.push({ ok: false, status: 'ERR', label, path, summary: e.message });
  }
}

const farmer = (await login('farmer@demo.com', 'FARMER')).token;
const buyer = (await login('buyer@demo.com', 'BUYER')).token;
const fpo = (await login('fpo@demo.com', 'FPO')).token;
const admin = (await login('admin@demo.com', 'ADMIN')).token;

const suite = [
  ['FARMER', farmer, [
    ['dashboard', 'GET', '/dashboard'],
    ['profile', 'GET', '/farmer/profile'],
    ['farms', 'GET', '/farmer/farms'],
    ['produce', 'GET', '/farmer/produce'],
    ['orders', 'GET', '/orders'],
    ['payments', 'GET', '/payments'],
    ['notifications', 'GET', '/farmer/notifications'],
    ['mark all read', 'PUT', '/farmer/notifications/read-all'],
    ['analytics', 'GET', '/farmer/analytics/summary'],
    ['schemes', 'GET', '/farmer/schemes'],
    ['ai insights', 'GET', '/ai/insights'],
    ['demand forecast', 'GET', '/ai/demand-forecast?crop=Tomato'],
    ['price prediction', 'GET', '/ai/price-prediction?crop=Tomato'],
    ['ai demand POST', 'POST', '/ai/demand', { cropName: 'Tomato', horizonDays: 14 }],
    ['ai price POST', 'POST', '/ai/price', { cropName: 'Onion' }],
    ['ai quality POST', 'POST', '/ai/quality', { crop: 'Tomato', moisture: 12, grade: 'A' }],
    ['quality scans', 'GET', '/quality/scans'],
    ['traceability batches', 'GET', '/traceability/my-batches'],
    ['mandi markets', 'GET', '/mandi/markets'],
    ['mandi prices', 'GET', '/mandi/prices'],
    ['mandi summary', 'GET', '/mandi/summary'],
    ['mandi commodities', 'GET', '/mandi/commodities'],
    ['mandi states', 'GET', '/mandi/states'],
    ['weather', 'GET', '/weather?city=Nashik&state=Maharashtra'],
    ['search', 'GET', '/search?q=tomato'],
    ['crops', 'GET', '/crops'],
    ['marketplace', 'GET', '/marketplace/listings'],
    ['blockchain verify', 'GET', '/blockchain/verify'],
    ['blockchain records', 'GET', '/blockchain/records'],
    ['blockchain dashboard', 'GET', '/blockchain/dashboard'],
    ['blockchain contracts', 'GET', '/blockchain/contracts'],
    ['disputes', 'GET', '/disputes'],
    ['escrow missing order', 'GET', '/escrow/nonexistent'],
    ['assistant session', 'GET', `/assistant/${farmer}`],
  ]],
  ['FPO', fpo, [
    ['dashboard', 'GET', '/dashboard'],
    ['profile', 'GET', '/fpo/profile'],
    ['farmers', 'GET', '/fpo/farmers'],
    ['inventory', 'GET', '/fpo/inventory'],
    ['aggregation', 'GET', '/fpo/aggregation'],
    ['payments', 'GET', '/fpo/payments'],
    ['settlements', 'GET', '/fpo/settlements'],
    ['analytics', 'GET', '/fpo/analytics/summary'],
    ['notifications', 'GET', '/fpo/notifications'],
    ['schemes', 'GET', '/fpo/schemes'],
    ['orders', 'GET', '/orders'],
    ['marketplace', 'GET', '/marketplace/listings'],
  ]],
  ['BUYER', buyer, [
    ['dashboard', 'GET', '/dashboard'],
    ['profile', 'GET', '/buyer/profile'],
    ['orders', 'GET', '/buyer/orders'],
    ['orders generic', 'GET', '/orders'],
    ['analytics', 'GET', '/buyer/analytics/summary'],
    ['notifications', 'GET', '/buyer/notifications'],
    ['mark all read', 'PUT', '/buyer/notifications/read-all'],
    ['schemes', 'GET', '/buyer/schemes'],
    ['marketplace', 'GET', '/marketplace/listings'],
    ['traceability batches', 'GET', '/traceability/my-batches'],
    ['quality scans', 'GET', '/quality/scans'],
  ]],
  ['ADMIN', admin, [
    ['overview', 'GET', '/admin/overview'],
    ['users', 'GET', '/admin/users'],
    ['verify farmers', 'GET', '/admin/verify/farmers'],
    ['orders', 'GET', '/admin/orders'],
    ['payments', 'GET', '/admin/payments'],
    ['schemes', 'GET', '/admin/schemes'],
    ['dashboard', 'GET', '/dashboard'],
  ]],
];

for (const [roleName, token, cases] of suite) {
  console.log(`\n### ${roleName}`);
  for (const [label, method, path, body] of cases) {
    await probe(label, method, path, token, body);
  }
}

const width = Math.max(...results.map((r) => r.label.length));
console.log('\n' + '='.repeat(104));
for (const r of results) {
  const flag = r.ok ? 'PASS' : 'FAIL';
  console.log(`${flag} ${String(r.status).padEnd(4)} ${r.label.padEnd(width)}  ${r.path}`);
  if (!r.ok) console.log(`         └─ ${r.summary}`);
}
const failed = results.filter((r) => !r.ok);
console.log('='.repeat(104));
console.log(`TOTAL: ${results.length}   PASS: ${results.length - failed.length}   FAIL: ${failed.length}`);
if (failed.length) {
  console.log('\nFAILED:');
  for (const f of failed) console.log(`  - ${f.label} (${f.path}) -> ${f.status} ${f.summary}`);
}
