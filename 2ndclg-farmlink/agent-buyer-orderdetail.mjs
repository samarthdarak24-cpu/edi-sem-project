// Follow-up probe: DOM structure of the orders table (order-number + variety +
// supplier), plus the order-detail and payments screens. Read-only.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:5173';
const API = process.env.API_URL || 'http://localhost:3011';
const PORT = 9426;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUYER_EMAIL = 'buyer@demo.com';
const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) { console.log('NO_BROWSER'); process.exit(0); }
const shots = join(process.cwd(), 'buyer-orders-shots');
if (!existsSync(shots)) mkdirSync(shots, { recursive: true });

const profile = mkdtempSync(join(tmpdir(), 'farmlink-bd-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1400', 'about:blank'], { stdio: 'ignore' });
let ws; let msgId = 0; const pending = new Map();
function send(method, params = {}, timeout = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); return; }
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
    } catch (e) { lastErr = e; if (!/^timeout/.test(e.message)) throw e; await sleep(700); }
  }
  throw lastErr;
}
async function goto(p, w = 4000) { await send('Page.navigate', { url: `${APP}${p}` }, 30000); await sleep(w); }
async function waitFor(expr, { tries = 50, gap = 700 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const v = await evalJs(`(() => { try { return ${expr}; } catch { return null; } })()`);
    if (v) return v; await sleep(gap);
  } return null;
}
async function shot(n) {
  try { const r = await send('Page.captureScreenshot', { format: 'png' }, 30000); writeFileSync(join(shots, `${n}.png`), Buffer.from(r.data, 'base64')); } catch {}
}
const login = (email) => `(async () => { const res = await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:${JSON.stringify(email)},password:'password123'})}); const j=await res.json(); if(!j.token) return 'NO_TOKEN'; localStorage.setItem('kn_token',j.token); localStorage.setItem('kisanexus_token',j.token); localStorage.setItem('kisanexus_user',JSON.stringify(j.user)); return 'OK:'+j.user.role; })()`;

try {
  let targets = null;
  for (let i = 0; i < 60; i += 1) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await goto('/login', 2500);
  const role = await evalJs(login(BUYER_EMAIL));
  console.log('login', role);

  await goto('/buyer/orders', 7000);
  await waitFor(`document.querySelectorAll('[data-testid="order-row"]').length > 0`);

  // Dump the inner DOM of the first two rows so we can see the exact structure.
  const dom = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')].slice(0, 3);
    return rows.map(r => ({ rowId: r.dataset.rowId, html: r.outerHTML.replace(/\\s+/g,' ').slice(0, 1800) }));
  })()`);
  console.log('\n=== ROW OUTER HTML (first 3) ===');
  for (const d of dom) console.log(`\n[row ${d.rowId}]\n${d.html}`);

  // Which cells hold cuids, and does an anchor/href exist for order number?
  const detail = await evalJs(`(() => {
    const clean = (s) => (s||'').replace(/\\s+/g,' ').trim();
    const rows = [...document.querySelectorAll('[data-testid="order-row"]')].slice(0, 5);
    return rows.map(r => {
      const tds = [...r.querySelectorAll('td')].map((td, i) => ({
        i, text: clean(td.textContent),
        links: [...td.querySelectorAll('a')].map(a => a.getAttribute('href')),
        testids: [...td.querySelectorAll('[data-testid]')].map(e => e.getAttribute('data-testid')),
      }));
      return { rowId: r.dataset.rowId, tds };
    });
  })()`);
  console.log('\n=== CELL BREAKDOWN (first 5) ===');
  console.log(JSON.stringify(detail, null, 1));

  // click first row to open order detail (if a row is clickable)
  const clicked = await evalJs(`(() => {
    const r = document.querySelector('[data-testid="order-row"]');
    const link = r.querySelector('a[href*="order"]');
    if (link) { link.click(); return 'LINK'; }
    r.click(); return 'ROW';
  })()`);
  await sleep(4000);
  const afterClick = await evalJs(`(() => ({ path: location.pathname, head: (document.body.innerText||'').replace(/\\s+/g,' ').slice(0,300) }))()`);
  console.log(`\n=== CLICK (${clicked}) -> ${afterClick.path} ===\n${afterClick.head}`);
  await shot('10-after-row-click');

  // order detail route directly (format from KNX number is unknown; try id route)
  const firstId = await evalJs(`document.querySelector('[data-testid="order-row"]')?.dataset.rowId`);
  for (const cand of ['/buyer/orders/' + firstId, '/orders/' + firstId]) {
    await goto(cand, 4500);
    const p = await evalJs(`(() => ({
      path: location.pathname,
      bad: [...new Set([...document.querySelectorAll('td,li,.chip,span,p,div')].map(n=>(n.textContent||'').replace(/\\s+/g,' ').trim()).filter(t=>t.length<60 && /\\bNaN\\b|\\bundefined\\b|\\[object Object\\]/.test(t)))].slice(0,6),
      head: (document.body.innerText||'').replace(/\\s+/g,' ').slice(0,300),
      hasDate: /deliver/i.test(document.body.innerText||''),
    }))()`);
    console.log(`\n=== DETAIL ${cand} -> ${p.path} ===\n${p.head}\nBAD=${JSON.stringify(p.bad)}`);
    await shot('11-detail' + cand.replace(/\//g, '_'));
  }
} catch (e) {
  console.log('HARNESS ERROR', e && e.message || e);
} finally {
  try { ws?.close(); } catch {}
  try { proc.kill(); } catch {}
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
process.exit(0);
