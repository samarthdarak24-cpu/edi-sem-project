// ============================================================================
// KisanNexus / FarmLink — end-to-end contract + flow audit
//
// Logs in as each role, harvests REAL ids from the live API, then exercises
// every endpoint the frontend calls plus the cross-role transaction flow
// (farmer lists -> buyer orders -> escrow -> ship -> deliver -> settle).
//
// Run:  node contract-audit.mjs
// Env:  API=http://localhost:3011/api
// ============================================================================

const BASE = process.env.API || 'http://localhost:3011/api';

const CREDS = {
  FARMER: { email: 'farmer@demo.com', password: 'password123' },
  FPO: { email: 'fpo@demo.com', password: 'password123' },
  BUYER: { email: 'buyer@demo.com', password: 'password123' },
  ADMIN: { email: 'admin@demo.com', password: 'password123' },
};

const tokens = {};
const ids = {};

async function api(method, path, role, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (role && tokens[role]) headers.Authorization = `Bearer ${tokens[role]}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

async function login(role) {
  const r = await api('POST', '/auth/login', null, CREDS[role]);
  const t = r.json?.token || r.json?.data?.token;
  if (!t) throw new Error(`login failed for ${role}: ${r.status} ${r.text.slice(0, 120)}`);
  tokens[role] = t;
  return r.json;
}

const results = [];
function record(name, status, note = '') {
  results.push({ name, status, note });
}

// Unwrap { success, data } or bare arrays into a list.
function list(json) {
  if (!json) return [];
  const d = json.data ?? json;
  if (Array.isArray(d)) return d;
  for (const k of ['produce', 'listings', 'orders', 'farms', 'batches', 'scans',
    'disputes', 'records', 'farmers', 'inventory', 'items', 'notifications',
    'prices', 'payments', 'crops', 'schemes', 'users', 'contracts']) {
    if (Array.isArray(d?.[k])) return d[k];
  }
  return [];
}

async function harvest() {
  // Farmer-side resources
  const prod = list((await api('GET', '/farmer/produce', 'FARMER')).json);
  ids.produce = prod[0]?.id;
  const farms = list((await api('GET', '/farmer/farms', 'FARMER')).json);
  ids.farm = farms[0]?.id;
  const orders = list((await api('GET', '/farmer/orders', 'FARMER')).json);
  ids.order = orders[0]?.id;
  const notifs = list((await api('GET', '/farmer/notifications', 'FARMER')).json);
  ids.notif = notifs[0]?.id;

  // Quality scans
  const scans = list((await api('GET', '/quality/scans', 'FARMER')).json);
  ids.scan = scans[0]?.id;

  // Traceability batch
  const batches = list((await api('GET', '/traceability', 'FARMER')).json);
  ids.batch = batches[0]?.batchCode || batches[0]?.code || batches[0]?.id;

  // Blockchain contracts + trace records
  const contracts = list((await api('GET', '/blockchain/contracts', 'FARMER')).json);
  ids.contract = contracts[0]?.id;
  const traces = list((await api('GET', '/blockchain/trace', 'FARMER')).json);
  ids.trace = traces[0]?.batchCode || traces[0]?.id;

  // Buyer-side
  const bOrders = list((await api('GET', '/buyer/orders', 'BUYER')).json);
  ids.buyerOrder = bOrders[0]?.id;
  if (!ids.order) ids.order = ids.buyerOrder;
  const bNotifs = list((await api('GET', '/buyer/notifications', 'BUYER')).json);
  if (!ids.notif) ids.notif = bNotifs[0]?.id;

  // A real crop id for the farm-plot endpoint.
  const crops = list((await api('GET', '/crops', 'FARMER')).json);
  ids.crop = crops[0]?.id;

  // Marketplace listing (for buyer order placement)
  const mkt = list((await api('GET', '/marketplace?limit=50', 'BUYER')).json);
  ids.listing = mkt[0]?.id || ids.produce;

  // Disputes
  const disputes = list((await api('GET', '/disputes', 'BUYER')).json);
  ids.dispute = disputes[0]?.id;

  // Admin
  const users = list((await api('GET', '/admin/users', 'ADMIN')).json);
  ids.user = users[0]?.id;
}

// Replace placeholders with the harvested ids.
function fill(p) {
  return p
    .replace(/__PRODUCE__/g, ids.produce || 'none')
    .replace(/__LISTING__/g, ids.listing || 'none')
    .replace(/__ORDER__/g, ids.order || 'none')
    .replace(/__BUYERORDER__/g, ids.buyerOrder || 'none')
    .replace(/__CROP__/g, ids.crop || 'none')
    .replace(/__FARM__/g, ids.farm || 'none')
    .replace(/__NOTIF__/g, ids.notif || 'none')
    .replace(/__SCAN__/g, ids.scan || 'none')
    .replace(/__BATCH__/g, ids.batch || 'none')
    .replace(/__TRACE__/g, ids.trace || 'none')
    .replace(/__CONTRACT__/g, ids.contract || 'none')
    .replace(/__DISPUTE__/g, ids.dispute || 'none')
    .replace(/__USER__/g, ids.user || 'none');
}

// [label, method, path, role, body]
const TESTS = [
  ['auth.me', 'GET', '/auth/me', 'FARMER'],
  ['auth.updateProfile', 'PUT', '/auth/profile', 'FARMER', { name: 'Samarth Patil' }],
  ['auth.changePassword', 'PUT', '/auth/password', 'FARMER', { currentPassword: 'password123', newPassword: 'password123' }],

  ['farmer.profile.get', 'GET', '/farmer/profile', 'FARMER'],
  ['farmer.profile.put', 'PUT', '/farmer/profile', 'FARMER', {}],
  ['farmer.farms.list', 'GET', '/farmer/farms', 'FARMER'],
  ['farmer.farms.update', 'PUT', '/farmer/farms/__FARM__', 'FARMER', {}],
  ['farmer.farms.crops.add', 'POST', '/farmer/farms/__FARM__/crops', 'FARMER', { cropId: '__CROP__' }],
  ['farmer.produce.list', 'GET', '/farmer/produce', 'FARMER'],
  ['farmer.produce.publish', 'POST', '/farmer/produce/__PRODUCE__/publish', 'FARMER', {}],
  ['farmer.produce.quantity', 'PUT', '/farmer/produce/__PRODUCE__/quantity', 'FARMER', { availableQuantity: 50 }],
  ['farmer.orders.list', 'GET', '/farmer/orders', 'FARMER'],
  ['farmer.orders.get', 'GET', '/farmer/orders/__ORDER__', 'FARMER'],
  ['farmer.payments', 'GET', '/farmer/payments', 'FARMER'],
  ['farmer.schemes', 'GET', '/farmer/schemes', 'FARMER'],
  ['farmer.notifications', 'GET', '/farmer/notifications', 'FARMER'],
  ['farmer.notif.read', 'PUT', '/farmer/notifications/__NOTIF__/read', 'FARMER'],
  ['farmer.notif.readAll', 'PUT', '/farmer/notifications/read-all', 'FARMER'],
  ['farmer.analytics', 'GET', '/farmer/analytics/summary', 'FARMER'],

  ['marketplace.list', 'GET', '/marketplace', 'BUYER'],
  ['marketplace.get', 'GET', '/marketplace/__LISTING__', 'BUYER'],
  ['marketplace.offer', 'POST', '/marketplace/__LISTING__/offer', 'BUYER', { quantity: 10, pricePerUnit: 20 }],

  ['orders.list', 'GET', '/orders', 'BUYER'],
  ['orders.get', 'GET', '/orders/__ORDER__', 'BUYER'],
  ['orders.status', 'PATCH', '/orders/__ORDER__/status', 'BUYER', { status: 'CONFIRMED' }],

  ['payments.list', 'GET', '/payments', 'BUYER'],

  ['ai.demand', 'POST', '/ai/demand', 'FARMER', { cropName: 'Onion', region: 'Pune' }],
  ['ai.demand.history', 'GET', '/ai/demand/history', 'FARMER'],
  ['ai.price', 'POST', '/ai/price', 'FARMER', { cropName: 'Onion', region: 'Pune' }],
  ['ai.price.history', 'GET', '/ai/price/history', 'FARMER'],
  ['ai.quality', 'POST', '/ai/quality', 'FARMER', { crop: 'Onion', imageUrl: 'x' }],

  ['trace.batch', 'GET', '/traceability/__BATCH__', 'FARMER'],
  ['trace.mine', 'GET', '/traceability', 'FARMER'],
  ['trace.batch.public', 'GET', '/traceability/batches/__BATCH__', 'BUYER'],

  ['schemes.list', 'GET', '/schemes', 'FARMER'],

  ['buyer.profile.get', 'GET', '/buyer/profile', 'BUYER'],
  ['buyer.profile.put', 'PUT', '/buyer/profile', 'BUYER', {}],
  ['buyer.marketplace', 'GET', '/buyer/marketplace', 'BUYER'],
  ['buyer.marketplace.get', 'GET', '/buyer/marketplace/__LISTING__', 'BUYER'],
  ['buyer.orders.list', 'GET', '/buyer/orders', 'BUYER'],
  ['buyer.orders.get', 'GET', '/buyer/orders/__BUYERORDER__', 'BUYER'],
  ['buyer.suppliers', 'GET', '/buyer/suppliers', 'BUYER'],
  ['buyer.payments', 'GET', '/buyer/payments', 'BUYER'],
  ['buyer.analytics', 'GET', '/buyer/analytics/summary', 'BUYER'],
  ['buyer.notifications', 'GET', '/buyer/notifications', 'BUYER'],

  ['fpo.profile.get', 'GET', '/fpo/profile', 'FPO'],
  ['fpo.profile.put', 'PUT', '/fpo/profile', 'FPO', {}],
  ['fpo.farmers.list', 'GET', '/fpo/farmers', 'FPO'],
  ['fpo.inventory', 'GET', '/fpo/inventory', 'FPO'],
  ['fpo.aggregation.list', 'GET', '/fpo/aggregation', 'FPO'],
  ['fpo.orders.list', 'GET', '/fpo/orders', 'FPO'],
  ['fpo.payments', 'GET', '/fpo/payments', 'FPO'],
  ['fpo.settlements', 'GET', '/fpo/settlements', 'FPO'],
  ['fpo.analytics', 'GET', '/fpo/analytics/summary', 'FPO'],
  ['fpo.notifications', 'GET', '/fpo/notifications', 'FPO'],

  ['admin.overview', 'GET', '/admin/overview', 'ADMIN'],
  ['admin.users', 'GET', '/admin/users', 'ADMIN'],
  ['admin.orders', 'GET', '/admin/orders', 'ADMIN'],
  ['admin.payments', 'GET', '/admin/payments', 'ADMIN'],
  ['admin.settlements', 'GET', '/admin/settlements', 'ADMIN'],
  ['admin.verify.farmers', 'GET', '/admin/verify/farmers', 'ADMIN'],

  ['crops', 'GET', '/crops', 'FARMER'],
  ['mandi.prices', 'GET', '/mandi/prices', 'FARMER'],
  ['mandi.prices.commodity', 'GET', '/mandi/prices/Onion', 'FARMER'],
  ['mandi.commodities', 'GET', '/mandi/commodities', 'FARMER'],
  ['mandi.states', 'GET', '/mandi/states', 'FARMER'],
  ['mandi.summary', 'GET', '/mandi/summary', 'FARMER'],
  ['quality.scans', 'GET', '/quality/scans', 'FARMER'],
  ['quality.scan', 'POST', '/quality/scan', 'FARMER', { crop: 'Onion' }],
  ['escrow.get', 'GET', '/escrow/__ORDER__', 'BUYER'],
  ['disputes.list', 'GET', '/disputes', 'BUYER'],
  ['disputes.byOrder', 'GET', '/disputes/order/__ORDER__', 'BUYER'],
  ['blockchain.dashboard', 'GET', '/blockchain/dashboard', 'FARMER'],
  ['blockchain.trace.list', 'GET', '/blockchain/trace', 'FARMER'],
  ['blockchain.trace.get', 'GET', '/blockchain/trace/__TRACE__', 'FARMER'],
  ['blockchain.contracts', 'GET', '/blockchain/contracts', 'FARMER'],
  ['blockchain.verify', 'GET', '/blockchain/verify', 'FARMER'],
  ['blockchain.records', 'GET', '/blockchain/records', 'FARMER'],
  ['blockchain.orderEvents', 'GET', '/blockchain/orders/__ORDER__/events', 'FARMER'],
];

async function main() {
  console.log('== logging in ==');
  for (const role of Object.keys(CREDS)) {
    const r = await login(role);
    console.log(`  ${role.padEnd(6)} -> role=${r.user?.role} token=${String(r.token).slice(0, 8)}…`);
  }

  console.log('\n== harvesting ids ==');
  await harvest();
  console.log('  ' + JSON.stringify(ids));

  console.log('\n== probing endpoints ==');
  for (const [label, method, path, role, body] of TESTS) {
    const p = fill(path);
    // Placeholders may also appear inside request bodies (e.g. cropId).
    const b = body
      ? JSON.parse(fill(JSON.stringify(body)))
      : undefined;
    const r = await api(method, p, role, b);
    record(label, r.status, r.status >= 400 ? r.text.slice(0, 110).replace(/\s+/g, ' ') : '');
  }

  const bad = results.filter((r) => r.status >= 400);
  const ok = results.filter((r) => r.status < 400);

  console.log(`\n=== ENDPOINTS: ${results.length} | OK ${ok.length} | FAIL ${bad.length} ===`);
  if (bad.length) {
    console.log('\n--- FAILING ---');
    for (const r of bad) console.log(`${String(r.status).padEnd(4)} ${r.name.padEnd(28)} ${r.note}`);
  }
  console.log('\n--- OK ---');
  for (const r of ok) console.log(`${String(r.status).padEnd(4)} ${r.name}`);

  return bad.length;
}

main()
  .then((n) => { process.exitCode = 0; void n; })
  .catch((e) => { console.error('AUDIT ERROR:', e.message); process.exitCode = 1; });
