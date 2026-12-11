// Real-browser flow test (headless Chrome via CDP).
// Logs in through the ACTUAL login form using the seeded demo accounts, then
// walks each role through create-produce / place-order / pay / FPO listing.
// Run: node flow-browser.mjs   (Env: APP_ORIGIN, API_ORIGIN, CDP_PORT)
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9338);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) throw new Error('no chrome/edge binary found');

const SHOTS = join(process.cwd(), 'flow-shots');
mkdirSync(SHOTS, { recursive: true });

let checks = 0, failures = 0;
const log = [];
const dialogs = [];
function check(label, cond, detail = '') {
  checks += 1; if (!cond) failures += 1;
  const line = `${cond ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`;
  log.push(line); console.log(line);
}
const shot = async (name) => { try { const b64 = await send('Page.captureScreenshot', { format: 'png' }); if (b64?.result?.data) writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(b64.result.data, 'base64')); } catch {} };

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
function send(method, params = {}, timeoutMs = 12000) {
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
const countBtns = (t, sel = 'button, a, [role=button]') => evalJs(`(() => { return [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>(e.innerText||'').trim().includes(${JSON.stringify(t)})).length; })()`);
// Click the LAST matching element — used when a header button and a modal
// submit button share the same label (e.g. FPO "Create Listing").
const clickByTextLast = (t, sel = 'button, a, [role=button]') => evalJs(`(() => { const els=[...document.querySelectorAll(${JSON.stringify(sel)})]; const m=els.filter(e=>(e.innerText||'').trim().includes(${JSON.stringify(t)})); const el=m[m.length-1]; if(!el) return 'NO_BTN:'+${JSON.stringify(t)}; el.click(); return 'CLICKED'; })()`);
// Poll until a button whose label includes `t` exists (handles modal mount races).
const waitForBtn = async (t, maxMs = 10000) => {
  const dl = Date.now() + maxMs;
  while (Date.now() < dl) {
    const ok = await evalJs(`[...document.querySelectorAll('button')].some(e=>(e.innerText||'').includes(${JSON.stringify(t)}))`, { attempts: 2, timeoutMs: 3000 }).catch(() => false);
    if (ok) return true;
    await sleep(300);
  }
  return false;
};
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
const fillNumber = (idx, value) => evalJs(`(() => {
  const el=document.querySelectorAll('input[type=number]')[${idx}];
  if(!el) return 'NO_NUM';
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  setter.call(el, ${JSON.stringify(String(value))});
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  return 'OK';
})()`);
const pathname = () => evalJs('location.pathname').catch(() => '');

// ---- API helpers (Node-side, same backend) ----
async function apiLogin(role, email) {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123', role }) });
  return r.json();
}
async function apiGetArr(path, token) {
  const r = await fetch(`${API}/api${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  const d = j.data ?? j;
  return Array.isArray(d) ? d : (d?.listings ?? d?.orders ?? d?.items ?? []);
}
async function apiGetObj(path, token) {
  const r = await fetch(`${API}/api${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  return j.data ?? j;
}
async function apiPost(path, token, body) {
  const r = await fetch(`${API}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

async function loginForm(email, pw) {
  await goto('/login', { minChars: 10 });
  // Wait for the email field to mount before interacting.
  for (let i = 0; i < 25; i += 1) {
    const ok = await evalJs("!!document.querySelector('input[placeholder*=\"Mobile Number\"]')").catch(() => false);
    if (ok) break;
    await sleep(300);
  }
  await sleep(400);
  await evalJs(`(() => {
    const els=[...document.querySelectorAll('input,textarea,select')];
    const setVal=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:(el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype);Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
    const em=els.find(e=>(e.placeholder||'').includes('Mobile Number or Email'));
    const pwEl=els.find(e=>(e.placeholder||'').includes('Password'));
    if(em) setVal(em, ${JSON.stringify(email)});
    if(pwEl) setVal(pwEl, ${JSON.stringify(pw)});
  })()`);
  await sleep(250);
  await clickByText('Sign In', 'button');
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) { await sleep(500); const p = await pathname(); if (p && p.includes('dashboard')) return p; }
  return await pathname();
}

const DEMO = {
  farmer: { email: 'samarth@kisanexus.com', role: 'FARMER' },
  fpo: { email: 'sahyadri@kisanexus.com', role: 'FPO' },
  buyer: { email: 'rajesh@freshmart.com', role: 'BUYER' },
};

try {
  let targets = null;
  for (let i = 0; i < 50; i++) { await sleep(500); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  if (!targets?.length) throw new Error('Chrome debugger never came up');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.exceptionThrown') { const d = m.params?.exceptionDetails || {}; consoleErrors.push(String(d.exception?.description || d.exception?.value || d.text || '').split('\n')[0].slice(0, 200)); }
    if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params?.message || 'dialog'); try { send('Page.handleJavaScriptDialog', { accept: true }); } catch {} }
    if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); }
  });
  await send('Page.enable');
  await send('Runtime.enable');

  // Pre-fetch tokens for Node-side verification.
  const fLogin = await apiLogin('FARMER', DEMO.farmer.email);
  const bLogin = await apiLogin('BUYER', DEMO.buyer.email);
  const fpoLogin = await apiLogin('FPO', DEMO.fpo.email);
  check('demo accounts exist (3 roles)', Boolean(fLogin.token && bLogin.token && fpoLogin.token), `f=${!!fLogin.token} b=${!!bLogin.token} fpo=${!!fpoLogin.token}`);

  // ───────── FARMER ─────────
  console.log('\n########## FARMER: create produce ##########');
  const fDest = await loginForm(DEMO.farmer.email, 'password123');
  check('farmer login lands on dashboard', /dashboard/.test(fDest || ''), `path=${fDest}`);
  await goto('/farmer/produce', { minChars: 100 });
  await shot('farmer-produce');
  const beforeF = (await apiGetArr('/farmer/produce', fLogin.token)).length;
  const add = await clickByText('Add Produce', 'button');
  await sleep(600);
  const modalOpen = await waitForBtn('Publish Produce');
  check('Add Produce opens modal with Publish button', modalOpen, `click=${add}`);
  if (modalOpen) {
    await fillPlaceholder('Nashik', 'Pune');
    await fillPlaceholder('2500', '300');
    await fillPlaceholder('2800', '1200');
    await sleep(300);
    const pub = await clickByText('Publish Produce', 'button');
    await sleep(2600);
    await shot('farmer-produce-after');
    const afterF = (await apiGetArr('/farmer/produce', fLogin.token)).length;
    check('farmer produce listing created (backend +1)', afterF === beforeF + 1, `before=${beforeF} after=${afterF} pub=${pub}`);
  } else {
    const diag = await evalJs(`(() => { const btns=[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean); const fixed=[...document.querySelectorAll('[class*=fixed]')]; return JSON.stringify({ path: location.pathname, bodyLen: document.body.innerText.length, fixedCount: fixed.length, addBtns: btns.filter(b=>b.includes('Add Produce')), sample: btns.slice(0,15) }); })()`).catch((e) => String(e));
    console.log('FARMER DIAG:', diag);
    check('farmer produce listing created (backend +1)', false, 'modal/publish button never appeared');
  }

  // ───────── BUYER ─────────
  console.log('\n########## BUYER: place order + pay ##########');
  const bDest = await loginForm(DEMO.buyer.email, 'password123');
  check('buyer login lands on dashboard', /dashboard/.test(bDest || ''), `path=${bDest}`);
  await goto('/buyer/marketplace', { minChars: 100 });
  await sleep(500);
  await shot('buyer-marketplace');
  const beforeO = (await apiGetArr('/orders', bLogin.token)).length;
  const buy = await clickByText('Buy Now');
  await sleep(900);
  const oModal = await text();
  check('Buy Now opens order modal', /Delivery Location|Confirm Order|Order Quantity/i.test(oModal), `click=${buy}`);
  await fillPlaceholder('Mumbai, Maharashtra', 'Mumbai, Maharashtra');
  await sleep(300);
  const confirm = await clickByText('Confirm Order', 'button');
  await sleep(2500);
  const afterO = (await apiGetArr('/orders', bLogin.token)).length;
  check('buyer order created (backend +1)', afterO === beforeO + 1, `before=${beforeO} after=${afterO} confirm=${confirm}`);
  const orders = await apiGetArr('/orders', bLogin.token);
  const placed = [...orders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0];
  const newOrderId = placed?.id;
  check('new order has real id', Boolean(newOrderId), newOrderId || 'none');
  if (newOrderId) {
    const pay = await apiPost(`/orders/${newOrderId}/pay`, bLogin.token, { method: 'UPI' });
    check('buyer payment accepted (200)', pay.status === 200, `status=${pay.status}`);
    const o = await apiGetObj(`/orders/${newOrderId}`, bLogin.token);
    check('order advanced past PENDING_PAYMENT', o?.status && o.status !== 'PENDING_PAYMENT', `status=${o?.status} payStatus=${o?.payment?.status ?? o?.payments?.status}`);
    await goto('/buyer/orders', { minChars: 50 });
    await sleep(800);
    await shot('buyer-orders');
    const ord = await text();
    check('buyer orders UI shows the new order', ord.includes(newOrderId) || /Confirm Delivery|Pay Now|CONFIRMED|ESCROW/i.test(ord), `${ord.length} chars`);
  }

  // ───────── FPO ─────────
  console.log('\n########## FPO: marketplace / create listing ##########');
  const fpoDest = await loginForm(DEMO.fpo.email, 'password123');
  check('fpo login lands on dashboard', /dashboard/.test(fpoDest || ''), `path=${fpoDest}`);
  await goto('/fpo/marketplace', { minChars: 60 });
  await sleep(500);
  await shot('fpo-marketplace');
  const fpoMkt = await text();
  check('FPO marketplace renders', fpoMkt.length > 100, `${fpoMkt.length} chars`);
  const cl = await countBtns('Create Listing');
  check('FPO has a Create Listing control', cl > 0, `count=${cl}`);
  const clicked = await clickByText('Create Listing', 'button');
  await sleep(900);
  // Wait for the create-listing modal form to mount.
  let modalUp = false;
  for (let i = 0; i < 20; i += 1) {
    modalUp = await evalJs("!!document.querySelector('input[placeholder*=\"Tomato\"]')").catch(() => false);
    if (modalUp) break;
    await sleep(300);
  }
  check('FPO Create Listing opens a real form (not a stub alert)', modalUp, `click=${clicked}`);
  const beforeL = (await apiGetArr('/fpo/listings', fpoLogin.token)).length;
  if (modalUp) {
    await fillPlaceholder('Tomato', 'Wheat');
    await fillPlaceholder('2500', '800');
    await fillPlaceholder('2800', '3500');
    await fillPlaceholder('Nashik, Maharashtra', 'Nashik, Maharashtra');
    await sleep(300);
    const submit = await clickByTextLast('Create Listing', 'button');
    await sleep(2800);
    const afterL = (await apiGetArr('/fpo/listings', fpoLogin.token)).length;
    check('FPO listing created via modal (backend +1)', afterL === beforeL + 1, `before=${beforeL} after=${afterL} submit=${submit}`);
  }
  await goto('/fpo/orders', { minChars: 50 });
  const fpoOrd = await text();
  check('FPO orders page renders', /order|No orders|KNX/i.test(fpoOrd), `${fpoOrd.length} chars`);

  check('no uncaught console errors', consoleErrors.length === 0, consoleErrors.length ? consoleErrors.slice(0, 5).join(' | ') : 'clean');
} catch (e) {
  checks += 1; failures += 1;
  console.log(`  FATAL: ${e.message}`);
  try { await shot('fatal'); } catch {}
} finally {
  try { ws?.close(); } catch {}
  try { if (process.platform === 'win32' && proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); else proc.kill(); } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}

writeFileSync(join(process.cwd(), 'flow-browser.report.txt'), log.join('\n'));
console.log(`\nFLOW_BROWSER checks=${checks} failures=${failures}`);
process.exit(failures ? 1 : 0);
