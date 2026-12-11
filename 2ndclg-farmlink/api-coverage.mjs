// Audits every API path the frontend declares against the running backend.
//
// Extracts (method, path) pairs from src/system/*.ts, substitutes :params with
// real IDs pulled from the DB, and reports which ones the backend does not serve
// (404). Routes that 400/401/403 are present — the server rejected the payload
// or the caller, which proves the route exists.
//
// Usage: node api-coverage.mjs   (API must be running; default :3011)
import { readFileSync, readdirSync } from 'node:fs';

const API = process.env.API_ORIGIN || 'http://localhost:3011';

// --- discover (method, path) pairs from the frontend -------------------------

const srcDir = './src/system';
const pairs = new Map(); // "METHOD path" -> true

const CALL_RE = /\b(get|post|put|patch|del|delete)<[^>]*>\(\s*[`'"]([^`'"]+)[`'"]/g;

for (const file of readdirSync(srcDir)) {
  if (!file.endsWith('.ts')) continue;
  let text = readFileSync(`${srcDir}/${file}`, 'utf8');
  // Ignore commented-out code so template/dead calls aren't reported as gaps.
  text = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  let m;
  while ((m = CALL_RE.exec(text))) {
    let method = m[1].toUpperCase();
    if (method === 'DEL') method = 'DELETE';
    let path = m[2];
    if (!path.startsWith('/')) continue;
    if (path.startsWith('/api/')) path = path.slice(4);
    pairs.set(`${method} ${path}`, true);
  }
  // raw fetch() calls, e.g. fetch(`${API_BASE}/orders`)
  const FETCH_RE = /fetch\(\s*`?[^`'"]*?(\/[a-zA-Z][^`'"?]*)/g;
  while ((m = FETCH_RE.exec(text))) {
    let path = m[1];
    if (path.startsWith('/api/')) path = path.slice(4);
    if (path.startsWith('/')) pairs.set(`GET ${path}`, true);
  }
}

// --- fetch real IDs to substitute for :params -------------------------------

async function login(email) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const j = await r.json();
  if (!j.token) throw new Error(`login failed for ${email}`);
  return j.token;
}

// A token per role, chosen by the path being probed. Using an admin token for
// /farmer/* or /fpo/* yields a spurious 404 because those accounts have no
// matching profile row.
const TOKENS = {
  ADMIN: await login('admin@kisanexus.com'),
  FARMER: await login('demo.farmer@kisannexus.in'),
  FPO: await login('sahyadri@kisanexus.com'),
};

function roleFor(path) {
  if (path.startsWith('/farmer')) return 'FARMER';
  if (path.startsWith('/fpo')) return 'FPO';
  return 'ADMIN';
}

const token = TOKENS.ADMIN;
const auth = { Authorization: `Bearer ${token}` };

async function firstId(path, pick) {
  try {
    const r = await fetch(`${API}/api${path}`, { headers: auth });
    if (!r.ok) return null;
    const txt = await r.text();
    const hits = [...txt.matchAll(/"id":"([^"]+)"/g)].map((h) => h[1]);
    return hits[0] ?? null;
  } catch {
    return null;
  }
}

const orderId = await firstId('/orders');
const listingId = await firstId('/marketplace/listings');
const profileId = await firstId('/admin/verify/farmers');
const scanId = await firstId('/quality/scans');
const batchId = await firstId('/traceability/my-batches');
const notifId = await firstId('/notifications');

const sub = {
  ':id': orderId || listingId || 'x',
  ':orderId': orderId || 'x',
  ':batchId': batchId || 'x',
  ':batchCode': batchId || 'x',
  ':commodity': 'Tomato',
  ':cropId': 'x',
  ':certNumber': 'x',
  ':scanId': scanId || 'x',
  ':disputeId': 'x',
  ':listingId': listingId || 'x',
};

// Free-text params (emails, names) that are not :params but interpolated.
function substitute(path) {
  let out = path;
  for (const [k, v] of Object.entries(sub)) out = out.split(k).join(v);
  // any leftover :something
  out = out.replace(/:[a-zA-Z]+/g, 'x');
  return out;
}

// --- probe ------------------------------------------------------------------

const missing = [];
const present = [];
let n = 0;

for (const key of [...pairs.keys()].sort()) {
  const [method, rawPath] = key.split(' ');
  // Skip obviously non-API strings picked up from regex noise.
  if (/[<>{}]/.test(rawPath)) continue;
  if (rawPath === '/' || rawPath === '') continue;

  const path = substitute(rawPath);
  n += 1;

  let code;
  const roleAuth = { Authorization: `Bearer ${TOKENS[roleFor(rawPath)]}` };
  try {
    const res = await fetch(`${API}/api${path}`, {
      method,
      headers: { ...roleAuth, 'Content-Type': 'application/json' },
      body: method === 'GET' || method === 'DELETE' ? undefined : '{}',
    });
    code = res.status;
  } catch (e) {
    code = 0;
  }

  if (code === 404 || code === 0) missing.push(`${method} ${rawPath}  -> ${code}`);
  else present.push({ key: `${method} ${rawPath}`, code });
}

console.log(`audited ${n} frontend-declared endpoints against ${API}\n`);
console.log(`SERVED  : ${present.length}`);
console.log(`MISSING : ${missing.length}\n`);

if (missing.length) {
  console.log('--- not served by the backend (404) ---');
  for (const m of missing) console.log(`  ${m}`);
}
