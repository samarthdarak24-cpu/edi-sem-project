/** Second-pass audit: mutation endpoints, escrow, sub-resources, misc. */
const BASE = (process.env.API_ORIGIN || 'http://localhost:3011') + '/api';
const ROLES = {
  farmer: { email: 'farmer@demo.com', role: 'FARMER' },
  fpo: { email: 'fpo@demo.com', role: 'FPO' },
  buyer: { email: 'buyer@demo.com', role: 'BUYER' },
  admin: { email: 'admin@demo.com', role: 'ADMIN' },
};

const CASES = [
  // schemes
  ['GET', '/schemes', 'farmer', null],
  ['GET', '/schemes/PM-KISAN', 'farmer', null],
  // produce sub-actions
  ['PUT', '/farmer/produce/NOPE/quantity', 'farmer', { availableQuantity: 5 }],
  ['POST', '/farmer/produce/NOPE/publish', 'farmer', {}],
  // farm sub-resources
  ['DELETE', '/farmer/farms/NOPE', 'farmer', null],
  ['DELETE', '/farmer/farms/NOPE/crops/NOPE', 'farmer', null],
  // notifications
  ['PUT', '/farmer/notifications/NOPE/read', 'farmer', null],
  ['PUT', '/buyer/notifications/NOPE/read', 'buyer', null],
  ['PUT', '/fpo/notifications/NOPE/read', 'fpo', null],
  ['GET', '/notifications', 'farmer', null],
  ['PATCH', '/notifications/NOPE/read', 'farmer', null],
  ['PATCH', '/notifications/read-all', 'farmer', null],
  // order detail + actions
  ['GET', '/farmer/orders/NOPE', 'farmer', null],
  ['GET', '/fpo/orders/NOPE', 'fpo', null],
  ['GET', '/buyer/orders/NOPE', 'buyer', null],
  ['POST', '/farmer/orders/NOPE/accept', 'farmer', {}],
  ['POST', '/farmer/orders/NOPE/reject', 'farmer', {}],
  ['POST', '/farmer/orders/NOPE/ship', 'farmer', {}],
  ['POST', '/fpo/orders/NOPE/accept', 'fpo', {}],
  ['POST', '/fpo/orders/NOPE/reject', 'fpo', {}],
  ['POST', '/fpo/orders/NOPE/ship', 'fpo', {}],
  ['POST', '/orders/NOPE/cancel', 'buyer', {}],
  ['POST', '/buyer/orders/NOPE/cancel', 'buyer', {}],
  ['POST', '/buyer/orders/NOPE/confirm-delivery', 'buyer', {}],
  // marketplace actions
  ['POST', '/marketplace/NOPE/offer', 'buyer', { quantity: 1, pricePerUnit: 10 }],
  // payments
  ['POST', '/payments/NOPE/initiate', 'buyer', { method: 'UPI' }],
  ['PATCH', '/payments/NOPE/status', 'farmer', { status: 'PAID' }],
  // fpo aggregation + farmers
  ['POST', '/fpo/farmers', 'fpo', { farmerCode: 'F102' }],
  ['DELETE', '/fpo/farmers/NOPE', 'fpo', null],
  ['POST', '/fpo/aggregation', 'fpo', { cropId: 'x', cropName: 'Tomato' }],
  ['POST', '/fpo/aggregation/NOPE/items', 'fpo', { farmerId: 'x', quantity: 1 }],
  ['PUT', '/fpo/aggregation/NOPE/status', 'fpo', { status: 'LISTED' }],
  // traceability
  ['GET', '/traceability/NOPE', 'farmer', null],
  ['POST', '/traceability/NOPE/events', 'farmer', { eventType: 'PACKED' }],
  ['GET', '/traceability/my-batches', 'farmer', null],
  // escrow + disputes
  ['GET', '/escrow/NOPE', 'buyer', null],
  ['POST', '/escrow/NOPE/hold', 'buyer', {}],
  ['POST', '/escrow/NOPE/verify-delivery', 'buyer', {}],
  ['POST', '/escrow/NOPE/release', 'buyer', {}],
  ['POST', '/escrow/NOPE/refund', 'buyer', { reason: 'x' }],
  ['POST', '/escrow/NOPE/dispute', 'buyer', { reason: 'x' }],
  ['GET', '/disputes', 'admin', null],
  ['GET', '/disputes/order/NOPE', 'admin', null],
  ['POST', '/disputes/NOPE/resolve', 'admin', { resolution: 'FULL_REFUND' }],
  // blockchain extras
  ['POST', '/blockchain/trace', 'farmer', { product: 'Tomato', origin: 'Nashik' }],
  ['POST', '/blockchain/trace/NOPE/verify', 'farmer', {}],
  ['GET', '/blockchain/contracts', 'farmer', null],
  ['POST', '/blockchain/contracts/NOPE/simulate', 'farmer', {}],
  ['GET', '/blockchain/orders/NOPE/events', 'farmer', null],
  // quality
  ['POST', '/quality/scan', 'farmer', { crop: 'Tomato' }],
  ['POST', '/quality/NOPE/certificate', 'farmer', {}],
  // admin
  ['GET', '/admin/users', 'admin', null],
  ['GET', '/admin/orders', 'admin', null],
  ['GET', '/admin/payments', 'admin', null],
  ['GET', '/admin/verify/farmers', 'admin', null],
  ['GET', '/admin/schemes', 'admin', null],
  // buyer profile update
  ['PUT', '/buyer/profile', 'buyer', { businessName: 'Test Co' }],
  ['PUT', '/fpo/profile', 'fpo', { name: 'Test FPO' }],
  ['PUT', '/farmer/profile', 'farmer', { village: 'Dighoi' }],
  // auth
  ['PUT', '/auth/profile', 'farmer', { name: 'Test' }],
  ['PUT', '/auth/password', 'farmer', { currentPassword: 'demo123', newPassword: 'demo1234' }],
];

async function login(key) {
  const r = ROLES[key];
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: r.email, password: 'demo123', role: r.role }),
  });
  return (await res.json()).token;
}

(async () => {
  const tokens = {};
  for (const k of Object.keys(ROLES)) tokens[k] = await login(k);

  const results = [];
  for (const [method, path, role, body] of CASES) {
    try {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[role]}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      let p = null; try { p = await res.json(); } catch {}
      // 404 with a "not found" domain error is CORRECT for NOPE ids.
      const notFoundOk = res.status === 404 && /not found|no buyer|no farmer|no fpo/i.test(p?.message || p?.error || '');
      results.push({
        method, path, role, status: res.status,
        ok: res.status < 400 || notFoundOk,
        domainNotFound: notFoundOk,
        code: p?.errorCode || p?.error || null,
        msg: (p?.message || '').slice(0, 55) || null,
      });
    } catch (e) {
      results.push({ method, path, role, status: 'ERR', ok: false, msg: e.message });
    }
  }

  const fail = results.filter((r) => !r.ok);
  console.log('\n============ PASS 2 SUMMARY ============');
  console.log(`PASS: ${results.length - fail.length}   FAIL: ${fail.length}   TOTAL: ${results.length}`);
  console.log('\n---- MISSING ROUTES (real gaps) ----');
  for (const f of fail) {
    console.log(`${String(f.status).padEnd(5)} ${f.method.padEnd(6)} ${f.path.padEnd(42)} [${f.role}] ${f.msg || ''}`);
  }
  console.log('\n---- CORRECT 404 (domain not-found, route exists) ----');
  for (const r of results.filter((x) => x.domainNotFound)) {
    console.log(`${String(r.status).padEnd(5)} ${r.method.padEnd(6)} ${r.path.padEnd(42)} ${r.msg}`);
  }
})();
