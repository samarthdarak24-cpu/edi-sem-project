// ============================================================================
// Real-browser verification (headless Chrome via CDP).
//
// Complements dashboard-live.mjs (jsdom). Signs in for each role, seeds the
// session the way the login page does, then loads each dashboard and orders
// page in a real browser and asserts live backend data reached the DOM.
//
// Uses a polling evaluator: a SPA navigation recreates the execution context,
// so evaluations are retried until the new context answers instead of assuming
// a fixed settle time.
//
// Run:  node chrome-verify.mjs
// Env:  APP_ORIGIN, API_ORIGIN, CDP_PORT
// ============================================================================

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9335);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) throw new Error('no chrome/edge binary found');

let checks = 0;
let failures = 0;
function check(label, cond, detail = '') {
  checks += 1;
  if (!cond) failures += 1;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const profile = mkdtempSync(join(tmpdir(), 'farmlink-chrome-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

let ws;
const pending = new Map();
let id = 0;
const consoleErrors = [];

function send(method, params = {}, timeoutMs = 8000) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    try { ws.send(JSON.stringify({ id: mid, method, params })); }
    catch (e) { pending.delete(mid); reject(e); return; }
    setTimeout(() => {
      if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); }
    }, timeoutMs);
  });
}

/** Evaluate, retrying while the execution context is being swapped. */
async function evalJs(expression, { attempts = 12, timeoutMs = 5000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
      return r.result?.value;
    } catch (e) {
      lastErr = e;
      await sleep(400);
    }
  }
  throw lastErr;
}

/**
 * Navigate and wait until the new page's DOM is actually populated.
 * `until` lets a caller wait for a specific datum (e.g. an order ref) instead of
 * guessing a settle time — the shell renders long before the data does.
 */
async function goto(path, { minChars = 80, until = null, maxWait = 30000, retries = 2 } = {}) {
  let text = '';
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    // A cold Vite dev server compiles on demand and can take many seconds to
    // answer, so a slow Page.navigate must not abort the run — keep polling the
    // DOM either way and judge only by what actually renders.
    try {
      await send('Page.navigate', { url: `${APP}${path}` }, 20000);
    } catch { /* slow start; the poll below still applies */ }
    const deadline = Date.now() + maxWait;
    while (Date.now() < deadline) {
      await sleep(700);
      try {
        text = String(await evalJs('document.body ? document.body.innerText : ""', { attempts: 1, timeoutMs: 4000 }) || '');
        if (until ? until(text) : text.length >= minChars) return text;
      } catch { /* context swapping */ }
    }
    // A headless renderer occasionally lands on a blank page; navigating again
    // is cheaper (and more reliable) than raising the wait time.
  }
  return text;
}

async function login(role) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role.toLowerCase()}@demo.com`, password: 'password123' }),
  });
  return res.json();
}

const ROLES = [
  { role: 'FARMER', email: 'farmer@demo.com', dashboard: '/farmer/dashboard', orders: '/farmer/orders', catalogue: '/farmer/produce' },
  { role: 'BUYER', email: 'buyer@demo.com', dashboard: '/buyer/dashboard', orders: '/buyer/orders', catalogue: '/buyer/marketplace' },
  { role: 'FPO', email: 'fpo@demo.com', dashboard: '/fpo/dashboard', orders: '/fpo/orders', catalogue: '/fpo/produce' },
];

// The 13 public/marketing routes from the project spec's route map.
const PUBLIC_ROUTES = [
  ['/', 'HomePage'],
  ['/marketplace', 'MarketplacePage'],
  ['/ai-insights', 'AIInsightsPage'],
  ['/how-it-works', 'HowItWorksPage'],
  ['/about', 'AboutPage'],
  ['/traceability', 'TraceabilityPage'],
  ['/farmers', 'FarmersPage'],
  ['/buyers', 'BuyersPage'],
  ['/fpo', 'FpoPage'],
  ['/contact', 'ContactPage'],
  ['/login', 'CompleteLoginPage'],
  ['/register', 'CompleteRegisterPage'],
  ['/forgot-password', 'ForgotPassword'],
];

const LIVE_REF = /KNX-(?:OFR-\d{5,}|\d{5,}-[A-Z0-9]{4})/;
const DB_CROPS = ['Wheat', 'Pomegranate', 'Soybean'];

try {
  // ── connect ───────────────────────────────────────────────────────────────
  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await r.json();
      if (targets?.length) break;
    } catch { /* not up */ }
  }
  if (!targets?.length) throw new Error('Chrome debugger never came up');

  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params?.exceptionDetails || {};
      const desc = d.exception?.description || d.exception?.value || d.text || '';
      consoleErrors.push(String(desc).split('\n')[0].slice(0, 200));
    }
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');

  // Same-origin localStorage requires loading the app origin first.
  await goto('/login', { minChars: 10 });

  // ── public / marketing routes (no auth) ───────────────────────────────────
  console.log('\n########## PUBLIC ROUTES ##########');
  for (const [route, name] of PUBLIC_ROUTES) {
    // Floor is deliberately low: the reset-password form is genuinely ~116 chars,
    // while a blank/failed page is near zero.
    const text = await goto(route, { minChars: 100 });
    check(`${name} renders`, text.length > 100, `${text.length} chars`);
    check(`${name} no error text`,
      !/something went wrong|cannot read propert|is not a function|Backend and mock fallback unavailable/i.test(text));
  }

  for (const sc of ROLES) {
    console.log(`\n########## ${sc.role} ##########`);

    const { token, user } = await login(sc.role);
    check(`${sc.role}: api login`, Boolean(token), token ? 'token issued' : 'no token');

    // Seed exactly like the login page (both key families).
    await evalJs(`
      (() => {
        localStorage.setItem('kisanexus_token', ${JSON.stringify(token)});
        localStorage.setItem('kn_token', ${JSON.stringify(token)});
        localStorage.setItem('kisanexus_user', ${JSON.stringify(JSON.stringify(user))});
        localStorage.setItem('kn_user', ${JSON.stringify(JSON.stringify(user))});
        localStorage.setItem('kn_role', ${JSON.stringify(sc.role.toLowerCase())});
        localStorage.setItem('kisanexus_mode', 'live');
        return true;
      })()
    `);

    const dash = await goto(sc.dashboard, { minChars: 400 });
    check(`${sc.role}: dashboard renders`, dash.length > 400, `${dash.length} chars`);
    check(`${sc.role}: dashboard shell mounted`, /dashboard|marketplace|orders/i.test(dash));
    check(`${sc.role}: no error text`, !/something went wrong|cannot read propert|is not a function/i.test(dash));

    // Wait for a row of real data, not just the page shell.
    const cat = await goto(sc.catalogue, { minChars: 900 });
    const cropHits = DB_CROPS.filter((c) => cat.includes(c));
    check(`${sc.role}: catalogue shows live crops`, cropHits.length > 0,
      cropHits.length ? `found ${cropHits.join(', ')}` : `none (${cat.length} chars)`);

    const ord = await goto(sc.orders, {
      until: (t) => LIVE_REF.test(t) || /No orders/i.test(t),
    });
    const refMatch = ord.match(LIVE_REF);
    check(`${sc.role}: orders show live refs`, Boolean(refMatch),
      refMatch ? `e.g. ${refMatch[0]}` : 'no live KNX- ref');
    check(`${sc.role}: orders not empty`, !/No orders/i.test(ord) && ord.length > 300, `${ord.length} chars`);
  }

  check('no uncaught exceptions across the run', consoleErrors.length === 0,
    consoleErrors.length ? consoleErrors.slice(0, 3).join(' | ') : 'clean');
} catch (e) {
  // Keep whatever was already verified instead of losing it to an unhandled throw.
  checks += 1;
  failures += 1;
  console.log(`  FATAL: ${e.message}`);
} finally {
  try { ws?.close(); } catch {}
  try {
    if (process.platform === 'win32' && proc.pid) {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else proc.kill();
  } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}

console.log(`\nCHROME_VERIFY checks=${checks} failures=${failures}`);
process.exit(failures ? 1 : 0);
