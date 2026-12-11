/**
 * Endpoint audit — tests every path that src/system/http.ts calls against the
 * live backend, for each of the three dashboard roles.
 *
 * Reports: OK (backend served real data) / FAIL (status + error code)
 */

const BASE = (process.env.API_ORIGIN || 'http://localhost:3011') + '/api';

const ROLES = {
  farmer: { email: 'farmer@demo.com', role: 'FARMER' },
  fpo: { email: 'fpo@demo.com', role: 'FPO' },
  buyer: { email: 'buyer@demo.com', role: 'BUYER' },
  admin: { email: 'admin@demo.com', role: 'ADMIN' },
};

// [method, path, roles-to-test, body]
const ENDPOINTS = [
  // ---- shared / auth
  ['GET', '/auth/me', ['farmer', 'fpo', 'buyer'], null],
  ['GET', '/crops', ['farmer'], null],

  // ---- dashboard
  ['GET', '/dashboard', ['farmer', 'fpo', 'buyer'], null],

  // ---- FARMER (httpFarmer)
  ['GET', '/farmer/profile', ['farmer'], null],
  ['GET', '/farmer/farms', ['farmer'], null],
  ['GET', '/farmer/produce', ['farmer'], null],
  ['GET', '/farmer/orders', ['farmer'], null],
  ['GET', '/farmer/payments', ['farmer'], null],
  ['GET', '/farmer/schemes', ['farmer'], null],
  ['GET', '/farmer/notifications', ['farmer'], null],
  ['GET', '/farmer/analytics/summary', ['farmer'], null],

  // ---- MARKETPLACE (httpMarketplace)
  ['GET', '/marketplace', ['farmer', 'buyer', 'fpo'], null],

  // ---- ORDERS (httpOrders)
  ['GET', '/orders', ['farmer', 'buyer', 'fpo'], null],

  // ---- PAYMENTS (httpPayments)
  ['GET', '/payments', ['farmer', 'buyer', 'fpo'], null],

  // ---- AI (httpAI)
  ['POST', '/ai/demand', ['farmer'], { cropName: 'Tomato', region: 'Nashik', period: '30' }],
  ['GET', '/ai/demand/history', ['farmer'], null],
  ['POST', '/ai/price', ['farmer'], { cropName: 'Tomato', region: 'Nashik' }],
  ['GET', '/ai/price/history', ['farmer'], null],
  ['POST', '/ai/quality', ['farmer'], { imageUrl: 'x', crop: 'Tomato' }],
  ['GET', '/ai/demand-forecast?crop=Tomato', ['farmer'], null],
  ['GET', '/ai/price-prediction?crop=Tomato&currentPrice=2700', ['farmer'], null],
  ['GET', '/ai/insights', ['farmer'], null],

  // ---- TRACEABILITY (httpTrace)
  ['GET', '/traceability', ['farmer'], null],
  ['GET', '/traceability/batches/NOPE', ['farmer'], null],

  // ---- SCHEMES (httpSchemes)
  ['GET', '/schemes', ['farmer', 'buyer', 'fpo'], null],

  // ---- BUYER (httpBuyer)
  ['GET', '/buyer/profile', ['buyer'], null],
  ['GET', '/buyer/marketplace', ['buyer'], null],
  ['GET', '/buyer/orders', ['buyer'], null],
  ['GET', '/buyer/suppliers', ['buyer'], null],
  ['GET', '/buyer/payments', ['buyer'], null],
  ['GET', '/buyer/analytics/summary', ['buyer'], null],
  ['GET', '/buyer/notifications', ['buyer'], null],

  // ---- FPO (httpFpo)
  ['GET', '/fpo/profile', ['fpo'], null],
  ['GET', '/fpo/farmers', ['fpo'], null],
  ['GET', '/fpo/inventory', ['fpo'], null],
  ['GET', '/fpo/aggregation', ['fpo'], null],
  ['GET', '/fpo/orders', ['fpo'], null],
  ['GET', '/fpo/payments', ['fpo'], null],
  ['GET', '/fpo/settlements', ['fpo'], null],
  ['GET', '/fpo/analytics/summary', ['fpo'], null],
  ['GET', '/fpo/notifications', ['fpo'], null],

  // ---- ADMIN
  ['GET', '/admin/overview', ['admin'], null],

  // ---- MANDI (httpMandi)
  ['GET', '/mandi/markets', ['farmer'], null],
  ['GET', '/mandi/prices', ['farmer'], null],
  ['GET', '/mandi/prices/Tomato', ['farmer'], null],
  ['GET', '/mandi/commodities', ['farmer'], null],
  ['GET', '/mandi/states', ['farmer'], null],
  ['GET', '/mandi/summary', ['farmer'], null],

  // ---- QUALITY (httpQuality)
  ['GET', '/quality/scans', ['farmer'], null],

  // ---- BLOCKCHAIN
  ['GET', '/blockchain/verify', ['farmer'], null],
  ['GET', '/blockchain/records', ['farmer'], null],
  ['GET', '/blockchain/dashboard', ['farmer'], null],
  ['GET', '/blockchain/contracts', ['farmer'], null],
  ['GET', '/blockchain/trace', ['farmer'], null],
];

async function login(key) {
  const r = await ROLES[key];
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: r.email, password: 'demo123', role: r.role }),
  });
  const j = await res.json();
  return j.token;
}

async function hit(token, method, path, body) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let payload = null;
  try { payload = await res.json(); } catch { /* non-json */ }
  return { status: res.status, payload };
}

(async () => {
  const tokens = {};
  for (const k of Object.keys(ROLES)) {
    try { tokens[k] = await login(k); } catch (e) { tokens[k] = null; }
  }

  const results = [];
  for (const [method, path, roles, body] of ENDPOINTS) {
    for (const role of roles) {
      const token = tokens[role];
      if (!token) { results.push({ method, path, role, status: 'NO_TOKEN' }); continue; }
      try {
        const { status, payload } = await hit(token, method, path, body);
        const okShape = payload && payload.success !== false && status < 400;
        results.push({
          method, path, role, status,
          ok: okShape,
          code: payload?.errorCode || payload?.error || null,
          msg: (payload?.message || '').slice(0, 60) || null,
        });
      } catch (e) {
        results.push({ method, path, role, status: 'ERR', ok: false, msg: e.message });
      }
    }
  }

  const pass = results.filter((r) => r.ok);
  const fail = results.filter((r) => !r.ok);

  console.log('\n================ RESULT SUMMARY ================');
  console.log(`PASS: ${pass.length}    FAIL: ${fail.length}    TOTAL: ${results.length}`);
  console.log('\n---------------- FAILURES ----------------');
  for (const f of fail) {
    console.log(`${String(f.status).padEnd(6)} ${f.method.padEnd(5)} ${f.path.padEnd(48)} [${f.role}] ${f.code || ''} ${f.msg || ''}`);
  }

  console.log('\n---------------- PASSING ----------------');
  for (const p of pass) {
    console.log(`${String(p.status).padEnd(6)} ${p.method.padEnd(5)} ${p.path.padEnd(48)} [${p.role}]`);
  }
})();
