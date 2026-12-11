// Probe: what does the live backend actually serve for each screen's data?
// Prints row counts so the browser audit can assert the UI shows the same.
const API = 'http://localhost:3011';

async function login(email) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  const j = await r.json();
  if (!j.token) throw new Error(`login failed for ${email}: ${JSON.stringify(j).slice(0, 120)}`);
  return j.token;
}

const get = async (token, path) => {
  const r = await fetch(`${API}/api${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, json: j };
};

/** Find the first array of objects in a response, whatever the envelope. */
function findArray(obj, depth = 0) {
  if (depth > 4 || !obj || typeof obj !== 'object') return null;
  if (Array.isArray(obj)) return obj.length ? obj : null;
  for (const v of Object.values(obj)) {
    if (Array.isArray(v) && v.length) return v;
    const deeper = findArray(v, depth + 1);
    if (deeper) return deeper;
  }
  return null;
}

const users = {
  admin: 'admin@demo.com',
  fpo: 'sahyadri@kisanexus.com',
  buyer: 'buyer@demo.com',
  farmer: 'farmer@demo.com',
};

const tokens = {};
for (const [role, email] of Object.entries(users)) {
  try { tokens[role] = await login(email); console.log(`logged in ${role} (${email})`); }
  catch (e) { console.log(`LOGIN FAILED ${role}: ${e.message}`); }
}

const plan = [
  ['admin', 'overview', '/admin/overview'],
  ['admin', 'users', '/admin/users'],
  ['admin', 'users?role=BUYER', '/admin/users?role=BUYER'],
  ['admin', 'users?role=FPO', '/admin/users?role=FPO'],
  ['admin', 'users?role=FARMER', '/admin/users?role=FARMER'],
  ['admin', 'orders', '/admin/orders'],
  ['admin', 'payments', '/admin/payments'],
  ['admin', 'verify/farmers', '/admin/verify/farmers'],
  ['fpo', 'orders', '/fpo/orders'],
  ['fpo', 'analytics/summary', '/fpo/analytics/summary'],
  ['buyer', 'marketplace', '/buyer/marketplace'],
  ['buyer', 'suppliers', '/buyer/suppliers'],
  ['buyer', 'payments', '/buyer/payments'],
  ['buyer', 'orders', '/orders'],
  ['farmer', 'orders', '/farmer/orders'],
  ['farmer', 'payments', '/farmer/payments'],
  ['farmer', 'produce', '/farmer/produce'],
  ['farmer', 'farms', '/farmer/farms'],
  ['farmer', 'notifications', '/farmer/notifications'],
  ['farmer', 'quality/scans', '/quality/scans'],
  ['farmer', 'analytics/summary', '/farmer/analytics/summary'],
  ['admin', 'marketplace', '/marketplace'],
  ['admin', 'mandi/prices/Tomato', '/mandi/prices/Tomato'],
];

const out = {};
for (const [role, label, path] of plan) {
  const token = tokens[role];
  if (!token) { out[label] = 'NO_TOKEN'; continue; }
  try {
    const { status, json } = await get(token, path);
    const arr = findArray(json);
    const keys = arr?.[0] ? Object.keys(arr[0]).slice(0, 12) : [];
    out[label] = { status, rows: arr ? arr.length : 0, keys };
    console.log(
      `${label.padEnd(28)} [${role}] status=${status} rows=${String(arr ? arr.length : 0).padStart(4)}` +
      (keys.length ? `\n     keys: ${keys.join(', ')}` : ''),
    );
  } catch (e) {
    out[label] = `ERR ${e.message}`;
    console.log(`${label.padEnd(28)} ERROR ${e.message}`);
  }
}

const { writeFileSync } = await import('node:fs');
writeFileSync('data-audit-baseline.json', JSON.stringify(out, null, 2));
console.log('\nbaseline written to data-audit-baseline.json');
