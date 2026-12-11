// Buyer Orders / Payments live-browser probe.
// Drives the real running app (Vite :5173 + API :3011) in headless Chrome over CDP
// and compares what the buyer orders table renders against what the API returns.
//
// Read-only toward the app: it clicks real controls but never writes source files.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:5173';
const API = process.env.API_URL || 'http://localhost:3011';
const PORT = 9422; // distinct from other agents
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BUYER_EMAIL = 'buyer@demo.com';
const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) { console.log('NO_BROWSER'); process.exit(0); }

let checks = 0; let failures = 0;
const broken = [];
const bugs = [];
function check(label, ok, detail = '') {
  checks += 1;
  if (!ok) { failures += 1; broken.push(label); }
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}
function bug(o) { bugs.push(o); console.log(`  BUG   [${o.severity}] ${o.route} :: ${o.what}`); }
const section = (n) => console.log(`\n--- ${n} ---`);

const shots = join(process.cwd(), 'buyer-orders-shots');
if (!existsSync(shots)) mkdirSync(shots, { recursive: true });

// ---------------------------------------------------------------- API baseline
async function apiLogin() {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: BUYER_EMAIL, password: 'password123' }),
  });
  const j = await r.json();
  return j.token;
}
async function apiOrders(token) {
  const r = await fetch(`${API}/api/buyer/orders?limit=50`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const j = await r.json();
  return j.data;
}

const profile = mkdtempSync(join(tmpdir(), 'farmlink-bo-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,1400', 'about:blank',
], { stdio: 'ignore' });

let ws; let msgId = 0; const pending = new Map();
function send(method, params = {}, timeout = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch (e) { pending.delete(id); rej(e); return; }
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout ${method}`)); } }, timeout);
  });
}
async function evalJs(expression, timeout = 20000) {
  let lastErr;
  for (let a = 0; a < 3; a += 1) {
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
async function goto(path, waitMs = 3500) {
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
  } catch { /* ignore */ }
}
const clickSel = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'NO_EL';
  el.click();
  return 'CLICKED';
})()`;
const login = (email) => `(async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ${JSON.stringify(email)}, password: 'password123' }),
  });
  const json = await res.json();
  if (!json.token) return 'NO_TOKEN';
  localStorage.setItem('kn_token', json.token);
  localStorage.setItem('kisanexus_token', json.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(json.user));
  return 'OK:' + json.user.role;
})()`;

try {
  // ------------------------------------------------------------------ API data
  section('API BASELINE');
  const token = await apiLogin();
  check('API login returns a token', !!token);
  const data = await apiOrders(token);
  const orders = data.orders || [];
  check(`API returns 22 orders (total=${data.total})`, data.total === 22 && orders.length === 22,
    `total=${data.total} page=${orders.length}`);
  const byNumber = new Map(orders.map((o) => [o.orderNumber, o]));
  const paymentStatuses = [...new Set(orders.map((o) => o.paymentStatus))];
  const apiDeliveryNonNull = orders.filter((o) => o.deliveryDate).length;
  const apiVarietyNull = orders.filter((o) => !(o.items?.[0]?.crop?.variety)).length;
  const apiTransportNonNull = orders.filter((o) => o.transportCost).length;
  console.log(`  paymentStatus values: ${paymentStatuses.join(',')}`);
  console.log(`  deliveryDate non-null: ${apiDeliveryNonNull}/22`);
  console.log(`  cropVariety null: ${apiVarietyNull}/22`);
  console.log(`  transportCost non-zero: ${apiTransportNonNull}/22`);

  // ------------------------------------------------------------------ connect
  let targets = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(400);
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch { /* not up */ }
  }
  if (!targets?.length) throw new Error('could not attach to browser');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  const consoleErrors = [];
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id); pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    } else if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push('EXCEPTION: ' + (m.params?.exceptionDetails?.text || ''));
    }
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Console.enable');

  // ------------------------------------------------------------------ auth
  section('AUTH');
  await goto('/login', 2500);
  const role = await evalJs(login(BUYER_EMAIL));
  check('logged in as BUYER before visiting /buyer/*', String(role) === 'OK:BUYER', String(role));
  if (String(role) !== 'OK:BUYER') throw new Error('buyer login failed: ' + role);

  // ================================================================== ORDERS
  section('BUYER ORDERS TABLE');
  await goto('/buyer/orders', 7000);
  const hasRows = await waitFor(`document.querySelectorAll('[data-testid="order-row"]').length > 0`, { tries: 60 });
  check('orders table renders rows', !!hasRows);
  await shot('01-orders-table');

  // Snapshot the whole table: headers, per-row text, and the recently-added columns.
  const snap = await evalJs(`(() => {
    const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const table = document.querySelector('table');
    const headers = table ? [...table.querySelectorAll('thead th')].map(th => clean(th.textContent)) : [];
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')];
    const parsed = rows.map(r => {
      const payCell = r.querySelector('[data-payment-status]');
      const cells = [...r.querySelectorAll('td')].map(td => clean(td.textContent));
      return {
        rowId: r.dataset.rowId,
        checked: r.dataset.checked,
        orderNumber: clean(r.querySelector('[data-testid="order-number"]')?.textContent),
        payStatusAttr: payCell?.getAttribute('data-payment-status') || null,
        payText: clean(payCell?.textContent),
        rowText: cells.join(' | '),
        cellCount: cells.length,
      };
    });
    return { headers, rowCount: rows.length, parsed };
  })()`);
  console.log(`  table headers: ${JSON.stringify(snap.headers)}`);
  console.log(`  rows rendered: ${snap.rowCount}`);
  if (snap.parsed[0]) console.log(`  row[0] cells: ${snap.parsed[0].rowText}`);

  // 1a. order number column
  const apiNumbers = new Set(orders.map((o) => o.orderNumber));
  const uiNumbers = snap.parsed.map((r) => r.orderNumber).filter(Boolean);
  const numbersShown = uiNumbers.filter((n) => apiNumbers.has(n)).length;
  check('KNX- order numbers render and match the API', numbersShown >= Math.min(10, snap.rowCount),
    `${numbersShown}/${snap.rowCount} matched (ui sample: ${uiNumbers.slice(0, 2).join(',')})`);

  // 1b. payment status chip
  const payAttr = snap.parsed.filter((r) => r.payStatusAttr).length;
  check('Payment cell carries data-payment-status', payAttr > 0, `${payAttr}/${snap.rowCount}`);
  if (payAttr === 0) {
    bug({ severity: 'major', route: '/buyer/orders', what: 'No cell exposes data-payment-status — Payment column missing/blank', api: paymentStatuses.join('/'), ui: 'no [data-payment-status] nodes' });
  } else {
    const uiPaySet = [...new Set(snap.parsed.map((r) => r.payStatusAttr))];
    const missingPay = snap.parsed.filter((r) => !r.payStatusAttr || !r.payText).length;
    check('every row shows a non-blank Payment status', missingPay === 0, `blank=${missingPay}`);
    if (missingPay) bug({ severity: 'major', route: '/buyer/orders', what: `${missingPay} rows render a blank Payment cell`, api: paymentStatuses.join('/'), ui: '— / empty', });
    console.log(`  UI payment statuses: ${uiPaySet.join(',')}`);
    // Cross-check the chip value against the API per row (match by order number).
    let mismatches = 0; const ex = [];
    for (const r of snap.parsed) {
      const api = byNumber.get(r.orderNumber);
      if (!api) continue;
      const apiP = String(api.paymentStatus || '').toUpperCase();
      const uiP = String(r.payStatusAttr || '').toUpperCase();
      const uiT = String(r.payText || '').toUpperCase();
      if (apiP && apiP !== uiP && !uiT.includes(apiP)) { mismatches += 1; if (ex.length < 3) ex.push(`${r.orderNumber}: api=${apiP} ui=${uiP}/${uiT}`); }
    }
    check('Payment chip value matches API paymentStatus', mismatches === 0, `${mismatches} mismatches ${ex.join('; ')}`);
    if (mismatches) bug({ severity: 'major', route: '/buyer/orders', what: 'Payment chip disagrees with API paymentStatus', api: paymentStatuses.join('/'), ui: ex.join('; ') });
  }

  // 1c. freight / transport cost + subtotal under amount
  const money = /₹?\s?[\d,]+/;
  const rowsWithMoney = snap.parsed.filter((r) => money.test(r.rowText)).length;
  check('amounts render in the rows', rowsWithMoney === snap.rowCount, `${rowsWithMoney}/${snap.rowCount}`);
  const freightish = await evalJs(`(() => {
    const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')];
    const out = [];
    for (const r of rows) {
      const t = clean(r.textContent);
      out.push({
        rowId: r.dataset.rowId,
        hasFreightWord: /freight|transport|shipping|delivery fee/i.test(t),
        hasSubtotalWord: /subtotal/i.test(t),
        text: t.slice(0, 220),
      });
    }
    return out;
  })()`);
  const freightRows = freightish.filter((r) => r.hasFreightWord).length;
  check('transport/freight cost is surfaced somewhere in the row', freightRows > 0, `${freightRows}/${snap.rowCount} rows`);
  // Per-row: an order whose API transportCost > 0 should show a freight value.
  const transportWithValue = orders.filter((o) => o.transportCost > 0).map((o) => o.orderNumber);
  const uiShowsTransport = snap.parsed.filter((r) => transportWithValue.includes(r.orderNumber) && /(freight|transport|shipping)/i.test(r.rowText)).length;
  check('orders with transportCost>0 show a transport value', uiShowsTransport > 0 || freightRows > 0,
    `api transport>0 orders=${transportWithValue.length}, ui freight rows=${uiShowsTransport}`);
  if (freightRows === 0) {
    bug({ severity: 'major', route: '/buyer/orders', what: 'transportCost/subtotal per order not surfaced on the row', api: `${apiTransportNonNull}/22 orders have transportCost>0 (e.g. 8400)`, ui: 'no freight/transport/subtotal text in any row' });
  }

  // 1d. variety next to crop name
  const varietyUi = snap.parsed.filter((r) => /(hybrid roma|nashik red|bt cotton)/i.test(r.rowText)).length;
  check('crop variety appears next to the crop name', varietyUi > 0, `${varietyUi}/${snap.rowCount} rows mention a known variety`);
  if (varietyUi === 0) {
    bug({ severity: 'major', route: '/buyer/orders', what: 'cropVariety not rendered', api: 'e.g. "Hybrid Roma", "Nashik Red", "Bt Cotton"', ui: 'no variety text found in any row' });
  }

  // 1e. delivery date
  const dateUi = snap.parsed.filter((r) => /\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(r.rowText)).length;
  check('delivery date column renders', dateUi > 0, `${dateUi}/${snap.rowCount} rows have a date`);
  console.log(`  NOTE: API deliveryDate non-null=${apiDeliveryNonNull}/22, UI date rows=${dateUi}`);
  if (apiDeliveryNonNull > 0 && dateUi === 0) {
    bug({ severity: 'major', route: '/buyer/orders', what: 'deliveryDate returned by API but never rendered', api: `${apiDeliveryNonNull} orders have deliveryDate`, ui: 'no date in any row' });
  } else if (apiDeliveryNonNull === 0) {
    console.log('  (deliveryDate is null for all 22 in the API, so UI absence is not conclusive here)');
  }

  // 2. placeholder / garbage scan across every visible cell
  section('PLACEHOLDER / GARBAGE SCAN');
  const garbage = await evalJs(`(() => {
    const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const bad = [];
    const isCuid = (s) => /^c[a-z0-9]{24}$/.test(s);
    const scan = (scope, label) => {
      const nodes = [...scope.querySelectorAll('td, th, .chip, [data-payment-status]')];
      for (const n of nodes) {
        const t = clean(n.textContent);
        if (!t) continue;
        if (t === '—' || t === '-' || t === '–') bad.push({ label, kind: 'em-dash', text: t });
        else if (/\\bNaN\\b/.test(t)) bad.push({ label, kind: 'NaN', text: t });
        else if (/\\bundefined\\b/.test(t)) bad.push({ label, kind: 'undefined', text: t });
        else if (/\\bnull\\b/i.test(t)) bad.push({ label, kind: 'null', text: t });
        else if (/\\[object Object\\]/.test(t)) bad.push({ label, kind: 'obj', text: t });
        else if (isCuid(t)) bad.push({ label, kind: 'cuid', text: t });
      }
    };
    if (document.querySelector('table')) scan(document.querySelector('table'), 'table');
    const collected = [];
    const seen = new Set();
    for (const b of bad) { const k = b.kind + '|' + b.text; if (!seen.has(k)) { seen.add(k); collected.push(b); } }
    return collected;
  })()`);
  const byKind = {};
  for (const g of garbage) byKind[g.kind] = (byKind[g.kind] || 0) + 1;
  console.log(`  placeholder hits: ${JSON.stringify(byKind)}; samples=${JSON.stringify(garbage.slice(0, 6))}`);
  const hardKinds = garbage.filter((g) => ['NaN', 'undefined', 'obj', 'cuid'].includes(g.kind));
  const dashKinds = garbage.filter((g) => g.kind === 'em-dash');
  check('no NaN / undefined / [object Object] / raw cuid in cells', hardKinds.length === 0, `${hardKinds.length} hits`);
  for (const g of hardKinds.slice(0, 6)) {
    bug({ severity: 'major', route: '/buyer/orders', what: `cell renders "${g.text}" (${g.kind}) in ${g.label}`, api: 'human-readable value expected', ui: g.text });
  }
  if (dashKinds.length) {
    // A dash is acceptable ONLY where the API itself is empty (e.g. null deliveryDate).
    console.log(`  em-dash placeholders present: ${dashKinds.length} — verifying against API nulls`);
  }

  // per-cell cross-check for blanks where an API value exists
  const blankVsApi = await evalJs(`(() => {
    const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')];
    const out = [];
    for (const r of rows) {
      out.push({
        orderNumber: clean(r.querySelector('[data-testid="order-number"]')?.textContent),
        empties: [...r.querySelectorAll('td')].filter(td => { const t = clean(td.textContent); return !t || t === '—' || t === '-'; }).map(td => td.className || td.getAttribute('data-testid') || 'td'),
      });
    }
    return out;
  })()`);
  const blanksWithApi = [];
  for (const b of blankVsApi) {
    const api = byNumber.get(b.orderNumber);
    if (!api) continue;
    if (b.empties.length && api.paymentStatus && api.totalAmount && api.orderNumber) blanksWithApi.push({ n: b.orderNumber, e: b.empties });
  }
  check('rows with a blank cell do not have corresponding API data (heuristic)',
    blanksWithApi.length === 0, `${blanksWithApi.length} rows w/ blank cells: ${JSON.stringify(blanksWithApi.slice(0, 2))}`);

  // ================================================================== CHECK-ALL
  section('CHECK-ALL');
  const headInfo = await evalJs(`(() => {
    const el = document.querySelector('[data-testid="orders-check-all"] input');
    return el ? { checked: el.checked, indeterminate: el.indeterminate } : null;
  })()`);
  check('header checkbox starts unchecked', headInfo && headInfo.checked === false && headInfo.indeterminate === false, JSON.stringify(headInfo));

  await evalJs(clickSel('[data-testid="orders-check-all"] input'));
  await sleep(900);
  const allSel = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')];
    const head = document.querySelector('[data-testid="orders-check-all"] input');
    return {
      total: rows.length, checked: rows.filter(r => r.dataset.checked === 'true').length,
      headChecked: head?.checked, headInd: head?.indeterminate,
      state: document.querySelector('[data-testid="orders-check-all-state"]')?.textContent,
      bar: document.querySelector('[data-testid="orders-check-all-count"]')?.textContent,
    };
  })()`);
  check('one click selects all 22 rows', allSel.checked === 22 && allSel.total === 22, `${allSel.checked}/${allSel.total}`);
  check('header reads checked, not indeterminate', allSel.headChecked === true && allSel.headInd === false,
    `checked=${allSel.headChecked} ind=${allSel.headInd}`);
  check('readout says "All selected"', allSel.state === 'All selected', allSel.state);
  check('bulk bar shows "22 orders selected"', /^\s*22 orders selected\s*$/.test(allSel.bar || ''), JSON.stringify(allSel.bar));
  await shot('02-orders-all-selected');

  // go partial
  await evalJs(`(() => {
    const row = document.querySelector('[data-testid="order-row"]');
    const id = row?.dataset.rowId;
    document.querySelector('[data-testid="order-check-' + id + '"] input')?.click();
    return id;
  })()`);
  await sleep(900);
  const partial = await evalJs(`(() => {
    const head = document.querySelector('[data-testid="orders-check-all"] input');
    return { checked: head?.checked, indeterminate: head?.indeterminate,
      state: document.querySelector('[data-testid="orders-check-all-state"]')?.textContent,
      bar: document.querySelector('[data-testid="orders-check-all-count"]')?.textContent };
  })()`);
  check('header goes DOM-indeterminate when one row is unchecked',
    partial.checked === false && partial.indeterminate === true,
    `checked=${partial.checked} indeterminate=${partial.indeterminate}`);
  check('readout says "Partial selection"', partial.state === 'Partial selection', partial.state);
  check('bulk bar shows "21 orders selected"', /21 orders selected/.test(partial.bar || ''), JSON.stringify(partial.bar));
  await shot('03-orders-partial');

  // back to all, then bulk action clears
  await evalJs(clickSel('[data-testid="orders-check-all"] input'));
  await sleep(800);
  const reAll = await evalJs(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`);
  check('clicking header from partial re-selects all', reAll === 'All selected', reAll);

  const bulkBtn = await evalJs(`(() => {
    const el = document.querySelector('[data-testid="orders-bulk-export"]');
    return el ? 'FOUND' : 'MISSING';
  })()`);
  if (bulkBtn === 'FOUND') {
    await evalJs(clickSel('[data-testid="orders-bulk-export"]'));
    const cleared = await waitFor(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent === 'None selected'`, { tries: 30, gap: 500 });
    const after = await evalJs(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`);
    check('bulk action clears the selection', cleared === true && after === 'None selected', after);
  } else {
    check('bulk action button present', false, 'orders-bulk-export missing');
  }

  // ================================================================== OTHER ROUTES
  for (const route of ['/buyer/payments', '/buyer/procurement', '/buyer/suppliers', '/buyer/requirements']) {
    section(`ROUTE ${route}`);
    await goto(route, 6000);
    const info = await evalJs(`(() => {
      const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
      const body = clean(document.body.innerText);
      const onLogin = location.pathname.includes('login');
      const isCuid = (s) => /^c[a-z0-9]{24}$/.test(s);
      const bad = [];
      for (const n of [...document.querySelectorAll('td, li, .chip, span, div')]) {
        const t = clean(n.textContent);
        if (t.length > 60) continue;
        if (/\\bNaN\\b|\\bundefined\\b|\\[object Object\\]/.test(t) || isCuid(t)) bad.push(t);
      }
      return { path: location.pathname, onLogin, len: body.length,
        head: body.slice(0, 160), bad: [...new Set(bad)].slice(0, 8),
        hasTable: !!document.querySelector('table'),
        rows: document.querySelectorAll('tbody tr').length };
    })()`);
    console.log(`  -> ${info.path} onLogin=${info.onLogin} table=${info.hasTable} rows=${info.rows} bad=${JSON.stringify(info.bad)}`);
    console.log(`     head: ${info.head}`);
    check(`${route} does not bounce to /login for a buyer`, info.onLogin === false, info.path);
    check(`${route} renders content (not a blank/error screen)`, info.len > 40, `len=${info.len}`);
    check(`${route} shows no NaN/undefined/[object Object]/cuid`, info.bad.length === 0, JSON.stringify(info.bad));
    for (const b of info.bad) {
      bug({ severity: 'major', route, what: `renders garbage text "${b}"`, api: 'human value expected', ui: b });
    }
    await shot('route' + route.replace(/\//g, '_'));
  }

  // ================================================================== CONSOLE
  section('CONSOLE');
  console.log('  raw console errors:');
  for (const e of consoleErrors.slice(0, 20)) console.log(`    ${e}`);
  const real = consoleErrors.filter((e) => e && !/favicon|404|WebSocket|Download the React DevTools/i.test(e));
  check('no uncaught console errors', real.length === 0, real.slice(0, 2).join(' | ') || 'clean');

  console.log(`\nScreenshots: ${shots}`);
} catch (e) {
  failures += 1; checks += 1; broken.push('harness');
  console.log(`\nHARNESS ERROR: ${e && e.message || e}`);
  if (e && e.stack) console.log(e.stack.split('\n').slice(0, 6).join('\n'));
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { proc.kill(); } catch { /* ignore */ }
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nBUYER_ORDERS checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken checks: ${broken.join(', ')}`);
console.log(`\n===== BUG LIST (${bugs.length}) =====`);
for (const b of bugs) console.log(`[${b.severity}] ${b.route} | ${b.what} | api=${b.api} | ui=${b.ui}`);
process.exit(0);
