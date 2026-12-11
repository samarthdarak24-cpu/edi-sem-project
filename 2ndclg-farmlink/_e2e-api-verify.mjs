import fs from 'node:fs';

const API = 'http://localhost:3011';
const roles = {
  farmer: 'farmer@demo.com',
  fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com',
};

const endpoints = {
  farmer: [
    ['GET', '/api/auth/me'], ['GET', '/api/farmer/profile'], ['GET', '/api/farmer/farms'],
    ['GET', '/api/farmer/produce'], ['GET', '/api/farmer/orders'], ['GET', '/api/farmer/payments'],
    ['GET', '/api/farmer/notifications'], ['GET', '/api/farmer/analytics/summary'],
    ['GET', '/api/dashboard'], ['GET', '/api/marketplace?limit=10'], ['GET', '/api/mandi/prices'],
    ['GET', '/api/quality/scans'], ['GET', '/api/traceability'], ['GET', '/api/blockchain/verify'],
    ['GET', '/api/logistics/shipments'], ['GET', '/api/payments?limit=5'], ['GET', '/api/orders?limit=5'],
    ['GET', '/api/notifications'], ['GET', '/api/crops'], ['GET', '/api/escrow/list'],
    ['POST', '/api/ai/demand', { cropName: 'Tomato', region: 'Pune' }],
    ['POST', '/api/ai/price', { cropName: 'Pomegranate', market: 'Pune', quality: 'B' }],
    ['GET', '/api/ai/insights'], ['GET', '/api/ai/demand/history?crop=Tomato'],
    ['GET', '/api/ai/price/history?crop=Tomato'], ['GET', '/api/mandi/summary'],
    ['GET', '/api/blockchain/records'], ['GET', '/api/logistics/dashboard'],
  ],
  fpo: [
    ['GET', '/api/auth/me'], ['GET', '/api/fpo/profile'], ['GET', '/api/fpo/farmers'],
    ['GET', '/api/fpo/inventory'], ['GET', '/api/fpo/aggregation'], ['GET', '/api/fpo/listings'],
    ['GET', '/api/fpo/orders'], ['GET', '/api/fpo/payments'], ['GET', '/api/fpo/settlements'],
    ['GET', '/api/fpo/analytics/summary'], ['GET', '/api/logistics/shipments'],
    ['GET', '/api/quality/scans'], ['GET', '/api/traceability'], ['GET', '/api/blockchain/verify'],
    ['GET', '/api/marketplace?limit=10'], ['GET', '/api/requirements/open'],
    ['GET', '/api/blockchain/records'], ['GET', '/api/logistics/dashboard'], ['GET', '/api/mandi/summary'],
  ],
  buyer: [
    ['GET', '/api/auth/me'], ['GET', '/api/buyer/profile'], ['GET', '/api/buyer/marketplace'],
    ['GET', '/api/buyer/orders'], ['GET', '/api/buyer/payments'], ['GET', '/api/buyer/suppliers'],
    ['GET', '/api/buyer/analytics/summary'], ['GET', '/api/buyer/procurement'],
    ['GET', '/api/buyer/requirements'], ['GET', '/api/requirements/open'],
    ['GET', '/api/escrow/list'], ['GET', '/api/logistics/shipments'],
    ['GET', '/api/quality/scans'], ['GET', '/api/traceability'], ['GET', '/api/blockchain/verify'],
    ['POST', '/api/ai/demand', { cropName: 'Pomegranate', region: 'Pune' }],
    ['POST', '/api/ai/price', { cropName: 'Pomegranate', market: 'Pune', quality: 'A' }],
    ['GET', '/api/disputes'], ['GET', '/api/blockchain/records'],
    ['GET', '/api/logistics/dashboard'], ['GET', '/api/mandi/summary'],
  ],
};

function sizeOf(data) {
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === 'object') {
    for (const k of ['prices', 'orders', 'produce', 'listings', 'scans', 'shipments', 'payments', 'farmers', 'batches', 'settlements', 'suppliers', 'requirements', 'records', 'events', 'batches', 'data']) {
      if (Array.isArray(data[k])) return data[k].length;
    }
    return Object.keys(data).length;
  }
  return data == null ? 0 : 1;
}

const report = [];
for (const [role, email] of Object.entries(roles)) {
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  }).then((r) => r.json());
  const token = login.token;
  for (const [method, path, body] of endpoints[role]) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let json = null;
    try { json = await res.json(); } catch { /* non-json */ }
    const data = json?.data ?? json;
    const size = sizeOf(data);
    // Buyers are intentionally blocked from the supplier-only open board.
    const expectedRoleGuard = role === 'buyer' && path === '/api/requirements/open' && res.status === 403;
    const ok = expectedRoleGuard || (res.ok && json?.success !== false && size > 0);
    report.push({ role, method, path, status: res.status, ok, expectedRoleGuard, size, message: json?.message });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${role.padEnd(6)} ${method} ${path} -> ${res.status} size=${size}`);
  }
}

fs.writeFileSync('reports/e2e-api-verification.json', JSON.stringify(report, null, 2));
const failed = report.filter((r) => !r.ok);
console.log(`\nAPI TOTAL ${report.length} | PASS ${report.length - failed.length} | FAIL ${failed.length}`);
for (const f of failed) console.log(`FAIL ${f.role} ${f.method} ${f.path} status=${f.status} size=${f.size} msg=${f.message ?? ''}`);
