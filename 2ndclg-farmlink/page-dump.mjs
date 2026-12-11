// Dump what a logged-in role actually renders on a set of routes, plus any
// console errors — for finding pages that mount to an empty shell.
//
// Run:  node page-dump.mjs FARMER /farmer/dashboard /farmer/produce
//       node page-dump.mjs FPO /fpo/dashboard /fpo/orders
//       node page-dump.mjs BUYER /buyer/marketplace /buyer/orders

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9345);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROLE = (process.argv[2] || 'FARMER').toUpperCase();
const ROUTES = process.argv.slice(3);
if (!ROUTES.length) ROUTES.push(`/${ROLE.toLowerCase()}/dashboard`);

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));

const profile = mkdtempSync(join(tmpdir(), 'farmlink-dump-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

let ws; const pending = new Map(); let id = 0;
const errors = [];
function send(method, params = {}, timeoutMs = 10000) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    try { ws.send(JSON.stringify({ id: mid, method, params })); } catch (e) { pending.delete(mid); reject(e); return; }
    setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); } }, timeoutMs);
  });
}
async function evalJs(expr, { attempts = 10, timeoutMs = 6000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, timeoutMs);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
      return r.result?.value;
    } catch (e) { lastErr = e; await sleep(350); }
  }
  throw lastErr;
}

try {
  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {}
  }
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
      errors.push(String(d.exception?.description || d.text || '').split('\n').slice(0, 2).join(' | ').slice(0, 300));
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      errors.push('console.error: ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    }
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');

  const EMAIL = process.env.EMAIL || `${ROLE.toLowerCase()}@demo.com`;
  const login = await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: process.env.PASSWORD || 'password123', role: ROLE }),
  })).json();
  if (!login.token) { console.error('login failed for', EMAIL, JSON.stringify(login).slice(0, 200)); process.exitCode = 1; }

  await send('Page.navigate', { url: `${APP}/login` }, 20000);
  await sleep(4000);
  await evalJs(`(() => {
    localStorage.setItem('kn_token', ${JSON.stringify(login.token)});
    localStorage.setItem('kisanexus_token', ${JSON.stringify(login.token)});
    localStorage.setItem('kn_user', ${JSON.stringify(JSON.stringify(login.user))});
    localStorage.setItem('kisanexus_user', ${JSON.stringify(JSON.stringify(login.user))});
    localStorage.setItem('kn_role', ${JSON.stringify(ROLE.toLowerCase())});
    localStorage.setItem('kisanexus_mode', 'live');
    return true;
  })()`);

  console.log(`ROLE=${ROLE}  user=${login.user?.id}  buyerId=${login.buyerId ?? '-'}\n`);

  for (const route of ROUTES) {
    errors.length = 0;
    await send('Page.navigate', { url: `${APP}${route}` }, 20000);
    await sleep(9000);
    const CLICK = process.env.CLICK;
    if (CLICK) {
      const clicked = await evalJs(`(() => {
        const els = [...document.querySelectorAll('button, a, [role="button"]')].filter((e) => e.getClientRects().length > 0);
        const el = els.find((e) => (e.innerText || '').trim().toLowerCase().includes(${JSON.stringify(CLICK.toLowerCase())}));
        if (!el) return { found: false, available: els.map((e) => (e.innerText || '').trim()).slice(0, 20) };
        el.click();
        return { found: true, text: (el.innerText || '').trim() };
      })()`);
      console.log('CLICK ' + JSON.stringify(CLICK) + ' -> ' + JSON.stringify(clicked));
      // Poll for the modal: if it flashes open and closes, a remount is
      // resetting local state right after the click.
      const seen = [];
      for (let i = 0; i < 15; i++) {
        await sleep(200);
        const has = await evalJs(`/Publish Produce/i.test(document.body.innerText || '')`).catch(() => null);
        seen.push(has ? '1' : '0');
        if (has) break;
      }
      console.log('modal-visible timeline (200ms steps): ' + seen.join(''));
    }
    const text = String(await evalJs(`document.body ? document.body.innerText : ''`).catch(() => ''));
    const html = await evalJs(`document.body ? document.body.innerHTML.length : 0`).catch(() => 0);
    console.log('='.repeat(70));
    console.log(`ROUTE ${route}   innerText=${text.length} chars  innerHTML=${html} bytes`);
    console.log('-'.repeat(70));
    console.log(text.slice(0, 1200) || '(EMPTY)');
    if (errors.length) {
      console.log('-'.repeat(70));
      console.log('ERRORS:');
      for (const e of [...new Set(errors)].slice(0, 6)) console.log('  ' + e);
    }
    console.log();
  }
} catch (e) {
  console.error('DUMP ERROR:', e.message);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try {
    if (process.platform === 'win32' && proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill();
  } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
