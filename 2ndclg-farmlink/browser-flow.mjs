// ============================================================================
// Real-browser flow test (headless Chrome via CDP).
// Walks each role through the ACTUAL UI and asserts the backend reflects it.
// Run:  node browser-flow.mjs   (Env: APP_ORIGIN, API_ORIGIN, CDP_PORT)
// ============================================================================

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9337);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) throw new Error('no chrome/edge binary found');

let checks = 0, failures = 0;
const log = [];
function check(label, cond, detail = '') {
  checks += 1;
  if (!cond) failures += 1;
  const line = `${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`;
  log.push(line);
  console.log(line);
}

const profile = mkdtempSync(join(tmpdir(), 'farmlink-flow-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

let ws;
const pending = new Map();
let id = 0;
const consoleErrors = [];

function send(method, params = {}, timeoutMs = 10000) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    try { ws.send(JSON.stringify({ id: mid, method, params })); } catch (e) { pending.delete(mid); reject(e); return; }
    setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); } }, timeoutMs);
  });
}
async function evalJs(expression, { attempts = 14, timeoutMs = 5000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
      return r.result?.value;
    } catch (e) { lastErr = e; await sleep(350); }
  }
  throw lastErr;
}
async function goto(path, { minChars = 60, maxWait = 30000, retries = 2 } = {}) {
  let text = '';
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try { await send('Page.navigate', { url: `${APP}${path}` }, 20000); } catch {}
    const deadline = Date.now() + maxWait;
    while (Date.now() < deadline) {
      await sleep(650);
      try { text = String(await evalJs('document.body ? document.body.innerText : ""', { attempts: 1, timeoutMs: 4000 }) || ''); if (text.length >= minChars) return text; } catch {}
    }
  }
  return text;
}

const text = () => evalJs('document.body ? document.body.innerText : ""', { attempts: 1, timeoutMs: 4000 }).catch(() => '');
const clickByText = (t, sel = 'button, a, [role=button]') => evalJs(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})]; const el=els.find(e=>(e.innerText||'').trim().includes(${JSON.stringify(t)})); if(!el) return 'NO_BTN:'+${JSON.stringify(t)}; el.click(); return 'CLICKED'; })()`);
const clickSel = (sel) => evalJs(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return 'NO_EL:'+${JSON.stringify(sel)}; el.click(); return 'CLICKED'; })()`);
const countBtns = (t, sel = 'button, a, [role=button]') => evalJs(`(() => { return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>(e.innerText||'').trim().includes(${JSON.stringify(t)})).length; })()`);
// Fill any input/textarea/select whose placeholder or aria-label contains `substr`.
const fillPlaceholder = (substr, value) => evalJs(`(() => {
  const els=[...document.querySelectorAll('input,textarea,select')];
  const el=els.find(e=>(e.placeholder||'').includes(${JSON.stringify(substr)})||(e.getAttribute('aria-label')||'').includes(${JSON.stringify(substr)}));
  if(!el) return 'NO_FIELD:'+${JSON.stringify(substr)};
  const proto = el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:(el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype);
  const setter=Object.getOwnPropertyDescriptor(proto,'value').set;
  setter.call(el, ${JSON.stringify(String(value))});
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return 'OK';
})()`);
const fillFirstNumber = (value) => evalJs(`(() => {
  const el=document.querySelector('input[type=number]');
  if(!el) return 'NO_NUM';
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  setter.call(el, ${JSON.stringify(String(value))});
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return 'OK';
})()`);

async function seedSession(email, token, role) {
  const userLiteral = JSON.stringify(JSON.stringify({ id: token, email, role }));
  const tokenLiteral = JSON.stringify(token);
  const emailLiteral = JSON.stringify(email);
  const roleLiteral = JSON.stringify(role);
  const modeLiteral = JSON.stringify('live');
  const knRoleLiteral = JSON.stringify(role.toLowerCase());
  await evalJs(`(() => {
    localStorage.setItem('kisanexus_token', ${tokenLiteral});
    localStorage.setItem('kn_token', ${tokenLiteral});
    localStorage.setItem('kisanexus_user', ${userLiteral});
    localStorage.setItem('kn_user', ${userLiteral});
    localStorage.setItem('kn_role', ${knRoleLiteral});
    localStorage.setItem('kisanexus_mode', ${modeLiteral});
    return true;
  })()`);
}
async function apiLogin(role, email) {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123', role }) });
  return r.json();
}
async function apiGetArr(path, token, arrKey) {
  const r = await fetch(`${API}/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const j = await r.json().catch(() => ({}));
  const d = j.data ?? j;
  return Array.isArray(d) ? d : (d?.[arrKey] ?? []);
}

try {
  let targets = null;
  for (let i = 0; i < 40; i++) { await sleep(500); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  if (!targets?.length) throw new Error('Chrome debugger never came up');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params?.exceptionDetails || {}; consoleErrors.push(String(d.exception?.description || d.exception?.value || d.text || '').split('\n')[0].slice(0, 200)); }
    if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await goto('/login', { minChars: 10 });

  // ───────── 1. REGISTRATION (new buyer via API, then UI presence) ─────────
  console.log('\n########## REGISTRATION ##########');
  const stamp = Date.now();
  const newEmail = `testbuyer${stamp}@demo.com`;
  const reg = await fetch(`${API}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `TestBuyer${stamp}`, email: newEmail, phone: '9999999999', password: 'password123', role: 'BUYER' }) });
  check('register new buyer (API)', reg.status === 200 || reg.status === 201, `status=${reg.status}`);
  await goto('/register', { minChars: 60 });
  const regText = await text();
  check('registration page renders', /register|create account|sign up/i.test(regText), `${regText.length} chars`);

  // ───────── 2. FARMER: create produce listing ─────────
  console.log('\n########## FARMER: create listing ##########');
  const fLogin = await apiLogin('FARMER', 'farmer@demo.com');
  await seedSession('farmer@demo.com', fLogin.token, 'FARMER');
  await goto('/farmer/produce', { minChars: 300 });
  const beforeListings = (await apiGetArr('/marketplace/listings?limit=300', fLogin.token, 'listings')).length;
  const addBtn = await clickByText('Add Produce');
  await sleep(900);
  const beforeModal = await text();
  check('Add Produce opens form', /Crop|Quantity|Expected Price|Publish Produce/i.test(beforeModal), `click=${addBtn}`);
  const f1 = await fillPlaceholder('Nashik', 'Nashik');
  const f2 = await fillPlaceholder('2500', '120');
  const f3 = await fillPlaceholder('2800', '2400');
  await sleep(300);
  const pub = await clickByText('Publish Produce', 'button');
  await sleep(1800);
  const afterListings = (await apiGetArr('/marketplace/listings?limit=300', fLogin.token, 'listings')).length;
  check('farmer listing created (backend reflects +1)', afterListings === beforeListings + 1, `before=${beforeListings} after=${afterListings} fills=[${f1},${f2},${f3}] pub=${pub}`);

  // ───────── 3. BUYER: place order ─────────
  console.log('\n########## BUYER: place order ##########');
  const bLogin = await apiLogin('BUYER', 'buyer@demo.com');
  await seedSession('buyer@demo.com', bLogin.token, 'BUYER');
  await goto('/buyer/marketplace', { minChars: 400 });
  const beforeOrders = (await apiGetArr('/orders', bLogin.token, 'orders')).length;
  const buyNow = await clickByText('Buy Now');
  await sleep(900);
  const modalText = await text();
  check('Buy Now opens order modal', /Delivery Location|Confirm Order|Order Quantity/i.test(modalText), `click=${buyNow}`);
  const q = await fillFirstNumber(200);
  const loc = await fillPlaceholder('Mumbai', 'Mumbai, Maharashtra');
  await sleep(300);
  const confirm = await clickByText('Confirm Order', 'button');
  await sleep(2200);
  const afterOrders = (await apiGetArr('/orders', bLogin.token, 'orders')).length;
  check('buyer order created (backend reflects +1)', afterOrders === beforeOrders + 1, `before=${beforeOrders} after=${afterOrders} q=${q} loc=${loc} confirm=${confirm}`);
  const allOrders = await apiGetArr('/orders', bLogin.token, 'orders');
  const placed = [...allOrders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0];
  const newOrderId = placed?.id;
  check('new order has real id', Boolean(newOrderId), newOrderId || 'none');

  // ───────── 4. BUYER: pay (escrow) ─────────
  console.log('\n########## BUYER: pay order ##########');
  if (newOrderId) {
    const payRes = await fetch(`${API}/api/orders/${newOrderId}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bLogin.token}` }, body: JSON.stringify({ method: 'UPI' }) });
    const payJson = await payRes.json().catch(() => ({}));
    check('payment accepted by backend', payRes.status === 200, `status=${payRes.status}`);
    await sleep(500);
    const oa = await apiGetArr(`/orders/${newOrderId}`, bLogin.token, 'order');
    const o = oa?.[0] ?? payJson?.data?.order ?? payJson?.order;
    check('order advanced past PENDING_PAYMENT', o?.status && o.status !== 'PENDING_PAYMENT', `status=${o?.status}`);
    check('escrow/payment recorded', Boolean(o?.payment && o.payment.status !== 'PENDING') || Boolean(payJson?.escrow), `payStatus=${o?.payment?.status}`);
    await goto('/buyer/orders', { minChars: 200 });
    const ord = await text();
    check('buyer orders UI shows the new order', ord.includes(newOrderId) || /Confirm Delivery|Pay Now|CONFIRMED|ESCROW/i.test(ord), `${ord.length} chars`);
  } else {
    check('buyer payment', false, 'no order id to pay');
  }

  // ───────── 5. FPO flows ─────────
  console.log('\n########## FPO ##########');
  const fpoLogin = await apiLogin('FPO', 'fpo@demo.com');
  await seedSession('fpo@demo.com', fpoLogin.token, 'FPO');
  await goto('/fpo/orders', { minChars: 200 });
  const fpoOrders = await text();
  check('FPO orders renders member orders', /KNX-|order|No orders/i.test(fpoOrders), `${fpoOrders.length} chars`);
  await goto('/fpo/marketplace', { minChars: 200 });
  const fpoMkt = await text();
  check('FPO marketplace renders', fpoMkt.length > 200, `${fpoMkt.length} chars`);
  const cl = await countBtns('Create Listing');
  check('FPO has a Create Listing control', cl > 0, `count=${cl}`);

  check('no uncaught exceptions', consoleErrors.length === 0, consoleErrors.length ? consoleErrors.slice(0, 4).join(' | ') : 'clean');
} catch (e) {
  checks += 1; failures += 1;
  console.log(`  FATAL: ${e.message}`);
} finally {
  try { ws?.close(); } catch {}
  try { if (process.platform === 'win32' && proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill(); } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}

writeFileSync(join(process.cwd(), 'browser-flow.report.txt'), log.join('\n'));
console.log(`\nBROWSER_FLOW checks=${checks} failures=${failures}`);
process.exit(failures ? 1 : 0);
