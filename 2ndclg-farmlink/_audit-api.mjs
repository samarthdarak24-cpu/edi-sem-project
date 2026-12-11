// Verifies every endpoint the frontend actually calls against the live backend.
// Path list is extracted from src/system/* so it reflects real usage, not guesses.
//
// NOTE: method matters. /matching/preview, /ai/price, /ai/demand and /ai/quality
// are POST-only, and notifications are marked read via
// PATCH /farmer/notifications/read-all. Probing them with GET reports a
// misleading 404 that looks like a missing feature.
const API = 'http://localhost:3011';

// method + path, as invoked by the frontend system layer.
const TARGETS = [
  ['GET', '/api/auth/me'],
  ['GET', '/api/farmer/profile'],
  ['GET', '/api/farmer/farms'],
  ['GET', '/api/farmer/produce'],
  ['GET', '/api/farmer/orders'],
  ['GET', '/api/farmer/payments'],
  ['GET', '/api/orders'],
  ['GET', '/api/payments'],
  ['GET', '/api/produce'],
  ['GET', '/api/crops'],
  ['GET', '/api/marketplace/listings'],
  ['GET', '/api/notifications'],
  ['PUT', '/api/farmer/notifications/read-all'],
  ['POST', '/api/ai/demand'],
  ['POST', '/api/ai/price'],
  ['POST', '/api/ai/quality'],
  ['GET', '/api/farmer/analytics/summary'],
  ['GET', '/api/quality/scans'],
  ['GET', '/api/mandi/markets'],
  ['GET', '/api/mandi/commodities'],
  ['GET', '/api/mandi/states'],
  ['GET', '/api/mandi/summary'],
  ['GET', '/api/fpo/profile'],
  ['GET', '/api/fpo/farmers'],
  ['GET', '/api/fpo/inventory'],
  ['GET', '/api/fpo/listings'],
  ['GET', '/api/fpo/payments'],
  ['GET', '/api/fpo/aggregation'],
  ['GET', '/api/fpo/settlements'],
  ['GET', '/api/fpo/analytics/summary'],
  ['GET', '/api/buyer/profile'],
  ['GET', '/api/buyer/requirements'],
  ['GET', '/api/buyer/orders'],
  ['GET', '/api/buyer/procurement'],
  ['GET', '/api/buyer/analytics/summary'],
  ['GET', '/api/requirements/open'],
  ['POST', '/api/matching/preview'],
  ['GET', '/api/logistics/dashboard'],
  ['GET', '/api/logistics/shipments'],
  ['GET', '/api/logistics/vehicles'],
  ['GET', '/api/traceability'],
  ['GET', '/api/disputes'],
  ['GET', '/api/blockchain/dashboard'],
  ['GET', '/api/blockchain/records'],
  ['GET', '/api/blockchain/contracts'],
  ['GET', '/api/admin/overview'],
  ['GET', '/api/admin/settlements'],
  ['GET', '/api/admin/verify/farmers'],
  ['GET', '/api/ai/insights'],
];

const ROLE_FOR = (p) => {
  if (p.startsWith('/api/farmer') || p === '/api/ai/insights') return 'farmer';
  if (p.startsWith('/api/fpo')) return 'fpo';
  if (p.startsWith('/api/buyer')) return 'buyer';
  // /requirements/open and /matching/preview are the *supplier-facing* views of
  // buyer demand — the backend requires FPO/FARMER/ADMIN, so probe as farmer.
  if (p.startsWith('/api/requirements') || p.startsWith('/api/matching')) return 'farmer';
  if (p.startsWith('/api/admin')) return 'admin';
  if (p.startsWith('/api/logistics')) return 'farmer';
  if (p.startsWith('/api/quality') || p.startsWith('/api/ai')) return 'farmer';
  return 'farmer';
};

const CREDS = {
  farmer: ['farmer@demo.com', 'password123'],
  fpo: ['fpo@demo.com', 'password123'],
  buyer: ['buyer@demo.com', 'password123'],
  admin: ['admin@demo.com', 'password123'],
};

/** Minimal bodies for the POST probes so Zod validation passes. */
const BODY_FOR = (p) => {
  if (p === '/api/ai/demand') return { cropName: 'Tomato', region: 'Nashik' };
  if (p === '/api/ai/price') return { cropName: 'Tomato', region: 'Nashik' };
  if (p === '/api/ai/quality') return { crop: 'Tomato' };
  if (p === '/api/matching/preview') return { cropName: 'Tomato', quantity: 1000, deliveryLocation: 'Pune' };
  return {};
};

const tokens = {};
for (const [role, [email, password]] of Object.entries(CREDS)) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const b = await r.json();
  tokens[role] = b.token;
  if (!b.token) console.log(`!! ${role} login failed ${r.status}`);
}

let pass = 0, fail = 0;
const failures = [];

for (const [method, path] of TARGETS) {
  const role = ROLE_FOR(path);
  const auth = { Authorization: `Bearer ${tokens[role]}`, 'Content-Type': 'application/json' };
  let status = 0, note = '';
  try {
    const r = await fetch(`${API}${path}`, {
      method,
      headers: auth,
      body: method === 'GET' ? undefined : JSON.stringify(BODY_FOR(path)),
    });
    status = r.status;
    const t = await r.text();
    if ((r.headers.get('content-type') || '').includes('json')) {
      try {
        const j = JSON.parse(t);
        if (j.success === false) {
          note = `success=false: ${String(j.message).slice(0, 70)}`;
        } else {
          // Flag handlers that answer with a bare payload instead of the
          // documented { success, data } envelope. The client now normalises
          // both, but a bare response is still a contract deviation worth
          // seeing in the report.
          const enveloped = typeof j?.success === 'boolean';
          const d = enveloped ? j.data : j;
          const shape = Array.isArray(d) ? `array[${d.length}]` : `obj{${Object.keys(d || {}).slice(0, 5).join(',')}}`;
          note = (enveloped ? '' : 'BARE! ') + shape;
        }
      } catch { note = 'parse-fail'; }
    } else {
      note = `NON-JSON(${(r.headers.get('content-type') || '').split(';')[0]})`;
    }
  } catch (e) { note = 'ERR ' + e.message.slice(0, 50); }

  const ok = status === 200;
  if (ok) pass++; else { fail++; failures.push(`${role} ${method} ${path} -> ${status} ${note}`); }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${String(status).padEnd(4)} ${method.padEnd(5)} ${path.padEnd(38)} ${note.slice(0, 80)}`);
}

console.log(`\n${'='.repeat(70)}\n${pass} ok, ${fail} failing`);
if (failures.length) { console.log('\nFAILURES:'); failures.forEach((f) => console.log('  ' + f)); }
