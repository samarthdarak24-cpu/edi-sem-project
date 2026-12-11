// ============================================================================
// Capture every fetch() the app makes while placing an order.
// Injects a recorder before any app code runs, drives the buyer flow, dumps
// method / url / status / request-body / response-body for each call.
//
// Run:  node browser-net.mjs
// Env:  APP_ORIGIN, API_ORIGIN, CDP_PORT, FORCE_MODE
// ============================================================================

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9343);
const FORCE_MODE = process.env.FORCE_MODE || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) throw new Error('no chrome/edge binary found');

const STAMP = Date.now();
const BUYER = { name: `Net Buyer ${STAMP}`, email: `netbuyer${STAMP}@demo.com`, password: 'password123', role: 'BUYER' };

const profile = mkdtempSync(join(tmpdir(), 'farmlink-net-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

let ws;
const pending = new Map();
let id = 0;

function send(method, params = {}, timeoutMs = 10000) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    try { ws.send(JSON.stringify({ id: mid, method, params })); }
    catch (e) { pending.delete(mid); reject(e); return; }
    setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); } }, timeoutMs);
  });
}

async function evalJs(expression, { attempts = 10, timeoutMs = 6000 } = {}) {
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

const RECORDER = `
window.__net = [];
(() => {
  const orig = window.fetch;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    const method = (init && init.method) || (input && input.method) || 'GET';
    const headers = (init && init.headers) || {};
    let reqBody = (init && init.body) || null;
    const entry = { method, url, auth: !!(headers && (headers.Authorization || headers.authorization)), reqBody, status: null, resp: null };
    window.__net.push(entry);
    try {
      const res = await orig.apply(this, arguments);
      entry.status = res.status;
      try {
        const clone = res.clone();
        const txt = await clone.text();
        entry.resp = txt.slice(0, 400);
      } catch (e) { entry.resp = '<unreadable>'; }
      return res;
    } catch (e) {
      entry.status = 'NETWORK_ERROR';
      entry.resp = String(e && e.message);
      throw e;
    }
  };
})();
`;

async function main() {
  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {}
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
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER });

  // register + prime the origin
  await fetch(`${API}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(BUYER),
  });

  await send('Page.navigate', { url: `${APP}/login` }, 20000);
  await sleep(4000);
  if (FORCE_MODE) {
    await evalJs(`localStorage.setItem('kisanexus_mode', ${JSON.stringify(FORCE_MODE)}); localStorage.setItem('kn_mode', ${JSON.stringify(FORCE_MODE)}); true`);
  }

  // log in through the real form
  await evalJs(`(() => {
    // Select the Buyer role tab first: the login page sends whichever tab is
    // active, and for @demo.com accounts the server reconciles the stored role
    // to it — picking the wrong tab silently rewrites the account's role.
    const tabs = [...document.querySelectorAll('button')].filter((b) => /^(farmer|buyer|fpo)$/i.test((b.innerText || '').trim()));
    const buyerTab = tabs.find((b) => /buyer/i.test(b.innerText || ''));
    if (buyerTab) buyerTab.click();
    return tabs.map((t) => t.innerText.trim());
  })()`);
  await sleep(500);
  await evalJs(`(() => {
    const set = (sel, v) => { const el = document.querySelector(sel); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); return true; };
    set('input[placeholder="Mobile Number or Email"]', ${JSON.stringify(BUYER.email)});
    set('input[placeholder="Password"]', ${JSON.stringify(BUYER.password)});
    const btn = [...document.querySelectorAll('button')].find((b) => /sign in|login/i.test(b.innerText || ''));
    if (btn) btn.click(); else { const f = document.querySelector('form'); if (f) f.requestSubmit(); }
    return true;
  })()`);
  await sleep(6000);

  console.log('mode:', await evalJs(`localStorage.getItem('kisanexus_mode') || '(default)'`));
  console.log('token stored:', await evalJs(`!!(localStorage.getItem('kn_token')||localStorage.getItem('kisanexus_token'))`));
  console.log('user stored:', await evalJs(`(localStorage.getItem('kn_user')||'').slice(0,60)`));
  console.log('url:', await evalJs(`location.pathname`));

  // go to the marketplace and place an order
  await send('Page.navigate', { url: `${APP}/buyer/marketplace` }, 20000);
  await sleep(6000);
  console.log('\n-- clicking Buy Now --');
  await evalJs(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /buy now/i.test(x.innerText||'')); if (b) { b.click(); return true; } return false; })()`);
  await sleep(1500);
  await evalJs(`(() => { const el = document.querySelector('input[placeholder="e.g. Mumbai, Maharashtra"]'); if (!el) return false; const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(el, 'Pune, Maharashtra'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(600);
  console.log('-- clicking Confirm Order --');
  await evalJs(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /confirm order/i.test(x.innerText||'')); if (b) { b.click(); return true; } return false; })()`);
  await sleep(5000);

  console.log('\nmodal text:', String(await evalJs(`(document.body.innerText||'').split('\\n').filter(l=>/order|error|could not|fail/i.test(l)).slice(0,8).join(' | ')`)).slice(0, 300));

  const net = await evalJs(`JSON.stringify(window.__net.slice(-40))`);
  const calls = JSON.parse(net || '[]');
  console.log(`\n=== ${calls.length} fetch() calls ===`);
  for (const c of calls) {
    console.log(`${String(c.status).padEnd(14)} ${c.method.padEnd(5)} auth=${c.auth ? 'Y' : 'n'}  ${c.url}`);
    if (c.status === null || c.status >= 400 || c.status === 'NETWORK_ERROR') {
      console.log(`                 req : ${String(c.reqBody).slice(0, 160)}`);
      console.log(`                 resp: ${String(c.resp).slice(0, 220)}`);
    }
  }
}

main()
  .catch((e) => { console.error('NET PROBE ERROR:', e.message); process.exitCode = 1; })
  .finally(async () => {
    try { ws?.close(); } catch {}
    try {
      if (process.platform === 'win32' && proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else proc.kill();
    } catch {}
    await sleep(400);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  });
