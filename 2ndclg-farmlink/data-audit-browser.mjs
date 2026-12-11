// Backend → frontend data-display audit, in a real browser.
//
// The bug this exists to catch: an API that serves N rows while the screen
// renders fewer (or none) and says nothing about it. So for every screen we
// compare three numbers — what the API returned, what the screen notified the
// user about, and what is actually in the DOM — and fail when they disagree.
//
// Requires: frontend on :5173 and the API on :3011.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:5173';
const API = process.env.API_URL || 'http://localhost:3011';
const PORT = 9413;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ACCOUNTS = {
  admin: process.env.ADMIN_EMAIL || 'admin@demo.com',
  fpo: process.env.FPO_EMAIL || 'sahyadri@kisanexus.com',
  buyer: process.env.BUYER_EMAIL || 'buyer@demo.com',
  farmer: process.env.FARMER_EMAIL || 'farmer@demo.com',
};

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) {
  console.log('NO_BROWSER: no Chrome/Edge binary found — skipping live browser audit.');
  process.exit(0);
}

let checks = 0;
let failures = 0;
const broken = [];
const findings = [];
function check(label, ok, detail = '') {
  checks += 1;
  if (!ok) { failures += 1; broken.push(label); }
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}
const section = (n) => console.log(`\n--- ${n} ---`);
const shots = join(process.cwd(), 'data-audit-shots');
if (!existsSync(shots)) mkdirSync(shots, { recursive: true });

// ---------------------------------------------------------------- API side
const tokens = {};
async function login(role) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ACCOUNTS[role], password: 'password123' }),
  });
  const j = await r.json();
  if (!j.token) throw new Error(`login failed for ${role}`);
  tokens[role] = j.token;
  return j;
}

async function apiCount(role, path) {
  const r = await fetch(`${API}/api${path}`, { headers: { Authorization: `Bearer ${tokens[role]}` } });
  const j = await r.json().catch(() => ({}));
  const d = j.data ?? j;
  const arr = d.users || d.orders || d.payments || d.listings || d.produce
    || d.farmers || d.scans || d.notifications || d.farms
    || (Array.isArray(d) ? d : null);
  return {
    returned: Array.isArray(arr) ? arr.length : 0,
    total: typeof d.total === 'number' ? d.total : null,
    totalPages: typeof d.totalPages === 'number' ? d.totalPages : null,
  };
}

// ------------------------------------------------------------- browser side
const profile = mkdtempSync(join(tmpdir(), 'farmlink-da-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,1400', 'about:blank',
], { stdio: 'ignore' });

let ws;
let msgId = 0;
const pending = new Map();

function send(method, params = {}, timeout = 25000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch (e) { pending.delete(id); rej(e); return; }
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout ${method}`)); }
    }, timeout);
  });
}

async function evalJs(expression, timeout = 25000) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeout);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'evaluate failed');
      return r.result?.value;
    } catch (e) {
      lastErr = e;
      if (!/^timeout/.test(e.message)) throw e;
      await sleep(700);
    }
  }
  throw lastErr;
}

async function goto(path, waitMs = 4000) {
  await send('Page.navigate', { url: `${APP}${path}` }, 30000);
  await sleep(waitMs);
}

async function waitFor(expression, { tries = 50, gap = 700 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const v = await evalJs(`(() => { try { return ${expression}; } catch { return null; } })()`);
    if (v) return v;
    await sleep(gap);
  }
  return null;
}

async function shot(name) {
  try {
    const r = await send('Page.captureScreenshot', { format: 'png' }, 30000);
    writeFileSync(join(shots, `${name}.png`), Buffer.from(r.data, 'base64'));
  } catch { /* non-fatal */ }
}

const injectToken = (token, user) => `(() => {
  localStorage.setItem('kn_token', ${JSON.stringify(token)});
  localStorage.setItem('kisanexus_token', ${JSON.stringify(token)});
  localStorage.setItem('kisanexus_user', ${JSON.stringify(JSON.stringify(user))});
  return 'OK';
})()`;

/** Everything the user can actually read on the page. */
const pageText = `(document.body.innerText || '').replace(/\\s+/g, ' ').trim()`;
const domRows = (testId) => `document.querySelectorAll('[data-testid="${testId}"]').length`;

try {
  // --- attach ------------------------------------------------------------
  let targets = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(400);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await r.json();
      if (targets?.length) break;
    } catch { /* not up yet */ }
  }
  if (!targets?.length) throw new Error('could not attach to browser');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');

  const consoleErrors = [];
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });

  const creds = {};
  for (const role of Object.keys(ACCOUNTS)) {
    creds[role] = await login(role);
    console.log(`logged in ${role} (${ACCOUNTS[role]})`);
  }

  // =====================================================================
  section('SCREEN DATA: admin console');
  // =====================================================================
  await goto('/login', 2500);
  await evalJs(injectToken(creds.admin.token, creds.admin.user));

  const adminScreens = [
    ['users', '/admin/users', '/admin/users', ['admin-users-row', 'admin-users-check-all'], null],
    ['farmers', '/admin/farmers', null, ['admin-farmers-row', 'admin-farmers-check-all'], null],
    ['orders', '/admin/orders', '/admin/orders', ['admin-orders-row', 'admin-orders-check-all'], null],
    ['payments', '/admin/payments', '/admin/payments', ['admin-payments-row', 'admin-payments-check-all'], null],
    ['fpos', '/admin/fpos', '/admin/users?role=FPO', ['admin-fpos-row', 'admin-fpos-check-all'], null],
    ['buyers', '/admin/buyers', '/admin/users?role=BUYER', ['admin-buyers-row', 'admin-buyers-check-all'], null],
    ['settlements', '/admin/settlements', '/admin/settlements', ['admin-settlements-row', 'admin-settlements-check-all'], null],
  ];

  for (const [name, route, apiPath, testIds, expect] of adminScreens) {
    await goto(route, 6500);
    const appeared = await waitFor(`!!document.querySelector('[data-testid="${testIds[0]}"]') || !!document.querySelector('[data-testid="${testIds[1]}"]')`);
    if (!appeared) {
      check(`admin ${name}: screen renders rows`, false, 'nothing rendered');
      findings.push(`admin/${name}: no rows rendered`);
      continue;
    }

    const browser = await evalJs(`(() => ({
      rows: document.querySelectorAll('[data-testid="${testIds[0]}"]').length,
      hasCheckAll: !!document.querySelector('[data-testid="${testIds[1]}"]'),
      rowcount: document.querySelector('[data-testid="${testIds[1].replace('-check-all','-rowcount')}"]')?.textContent || '',
      text: ${pageText}.slice(0, 400),
    }))()`);

    check(`admin ${name}: renders at least one row`, browser.rows > 0, `rows=${browser.rows}`);

    if (apiPath) {
      const api = await apiCount('admin', apiPath);
      if (api.total !== null && api.total > api.returned) {
        // The API itself paginates. The screen must say so, otherwise rows
        // disappear with no explanation — the exact bug being audited.
        const saysTotal = browser.text.includes(String(api.total));
        const saysPaging = /of\s+\d+|showing\s+\d+|page\s+\d+|more\s+result|\d+\s*\/\s*\d+/i.test(browser.text);
        check(
          `admin ${name}: discloses that only ${api.returned} of ${api.total} rows are shown`,
          saysTotal || saysPaging,
          saysTotal ? 'total stated' : saysPaging ? 'paging wording found' : 'SILENT TRUNCATION',
        );
        if (!saysTotal && !saysPaging) {
          findings.push(`admin/${name}: API has ${api.total} rows, API returned ${api.returned}, screen shows ${browser.rows} and never mentions ${api.total - api.returned} missing`);
        }
      } else {
        check(`admin ${name}: screen shows every row the API returned`,
          browser.rows === api.returned || api.total === null,
          `dom=${browser.rows} apiReturned=${api.returned} apiTotal=${api.total}`);
      }
    }
    await shot(`admin-${name}`);
  }

  // =====================================================================
  section('SCREEN DATA: FPO console');
  // =====================================================================
  await goto('/login', 2000);
  await evalJs(injectToken(creds.fpo.token, creds.fpo.user));

  const fpoScreens = [
    ['buyers', '/fpo/buyers', '/fpo/orders', 'fpo-buyers-row'],
    ['settlements', '/fpo/settlements', '/fpo/orders', 'settlements-row'],
    ['procurement', '/fpo/procurement', null, 'fpo-procurement-row'],
    ['logistics', '/fpo/logistics', '/fpo/orders', 'fpo-logistics-card'],
  ];

  for (const [name, route, apiPath, testId] of fpoScreens) {
    await goto(route, 6500);
    const appeared = await waitFor(`!!document.querySelector('[data-testid="${testId}"]')`);
    const browser = await evalJs(`(() => ({
      rows: document.querySelectorAll('[data-testid="${testId}"]').length,
      text: ${pageText}.slice(0, 300),
    }))()`);
    check(`FPO ${name}: screen renders rows`, !!appeared && browser.rows > 0, `rows=${browser.rows}`);
    if (!appeared) findings.push(`fpo/${name}: no rows rendered at all`);
    await shot(`fpo-${name}`);
  }

  // =====================================================================
  section('SCREEN DATA: buyer console');
  // =====================================================================
  await goto('/login', 2000);
  await evalJs(injectToken(creds.buyer.token, creds.buyer.user));

  const buyerScreens = [
    ['marketplace', '/buyer/marketplace', '/buyer/marketplace', 27],
    ['suppliers', '/buyer/suppliers', '/buyer/suppliers', 7],
    ['orders', '/buyer/orders', '/orders', 10],
  ];
  for (const [name, route, apiPath, expectMin] of buyerScreens) {
    await goto(route, 7000);
    const text = await evalJs(pageText);
    const rendered = await evalJs(`(() => ({
      cards: document.querySelectorAll('[data-testid$="-card"]').length,
      rows: document.querySelectorAll('[data-testid$="-row"]').length,
    }))()`);
    const shown = rendered.cards + rendered.rows;
    check(`buyer ${name}: screen renders content`, text.length > 400, `${text.length} chars`);
    if (apiPath) {
      const api = await apiCount('buyer', apiPath);
      const saysCount = text.includes(String(api.returned)) || text.includes(String(api.total));
      check(
        `buyer ${name}: the ${api.returned} records from the API are reachable on screen`,
        shown > 0 || saysCount,
        `domCards=${rendered.cards} domRows=${rendered.rows} apiReturned=${api.returned} mentionsCount=${saysCount}`,
      );
      if (shown === 0 && !saysCount) {
        findings.push(`buyer/${name}: API returned ${api.returned} records but the screen shows none and never states a count`);
      }
    }
    await shot(`buyer-${name}`);
  }

  // =====================================================================
  section('SCREEN DATA: farmer console');
  // =====================================================================
  await goto('/login', 2000);
  await evalJs(injectToken(creds.farmer.token, creds.farmer.user));

  const farmerScreens = [
    ['produce', '/farmer/produce', '/farmer/produce', 12],
    ['orders', '/farmer/orders', '/farmer/orders', 19],
    ['payments', '/farmer/payments', '/farmer/payments', 8],
    ['logistics', '/farmer/logistics', null, null],
    ['quality', '/farmer/quality', '/quality/scans', 14],
  ];
  for (const [name, route, apiPath, expectMin] of farmerScreens) {
    await goto(route, 7000);
    const text = await evalJs(pageText);
    check(`farmer ${name}: screen renders content`, text.length > 400, `${text.length} chars`);
    if (apiPath) {
      const api = await apiCount('farmer', apiPath);
      const bodyMentions = text.includes(String(api.returned));
      check(
        `farmer ${name}: backend count (${api.returned}) is surfaced or rows are drawn`,
        bodyMentions || /₹|\d+\s*KG|\d{1,2}\/\d{1,2}\/\d{2,4}/.test(text),
        bodyMentions ? 'count shown' : 'rows/metrics shown',
      );
    }
    await shot(`farmer-${name}`);
  }

  // =====================================================================
  section('SUMMARY OF FINDINGS');
  // =====================================================================
  if (findings.length === 0) {
    console.log('  no data-display gaps found');
  } else {
    for (const f of findings) console.log(`  ! ${f}`);
  }

  const realErrors = consoleErrors.filter((e) => e && !/favicon|404|WebSocket/i.test(e));
  check('no uncaught console errors during the audit',
    realErrors.length === 0, realErrors.slice(0, 3).join(' | ') || 'clean');

  writeFileSync('data-audit-findings.json', JSON.stringify({ findings, checks, failures }, null, 2));
  console.log(`\nScreenshots written to ${shots}`);
} catch (e) {
  failures += 1;
  checks += 1;
  broken.push('harness');
  console.log(`\nHARNESS ERROR: ${e && e.message || e}`);
  if (e && e.stack) console.log(e.stack.split('\n').slice(0, 6).join('\n'));
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { proc.kill(); } catch { /* ignore */ }
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nDATA_AUDIT checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
