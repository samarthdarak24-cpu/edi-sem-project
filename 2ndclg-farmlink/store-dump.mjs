// Dump the app's client-side Dexie/IndexedDB store after a role logs in.
// Tells us exactly what the dashboards have to render from — which is often
// where "the API returns data but the page is empty" comes from.
//
// Run:  node store-dump.mjs FPO
//       node store-dump.mjs BUYER

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011';
const PORT = Number(process.env.CDP_PORT || 9347);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROLE = (process.argv[2] || 'FPO').toUpperCase();
const ROUTE = process.argv[3] || `/${ROLE.toLowerCase()}/dashboard`;

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));

const profile = mkdtempSync(join(tmpdir(), 'farmlink-store-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

let ws; const pending = new Map(); let id = 0;
function send(method, params = {}, timeoutMs = 15000) {
  const mid = ++id;
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject });
    try { ws.send(JSON.stringify({ id: mid, method, params })); } catch (e) { pending.delete(mid); reject(e); return; }
    setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); } }, timeoutMs);
  });
}
async function evalJs(expr, { attempts = 10, timeoutMs = 8000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, timeoutMs);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
      return r.result?.value;
    } catch (e) { lastErr = e; await sleep(400); }
  }
  throw lastErr;
}

// Read every object store out of IndexedDB.
const DUMP = `
(async () => {
  const dbs = await indexedDB.databases();
  const out = {};
  for (const info of dbs) {
    const name = info.name;
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const stores = [...db.objectStoreNames];
    const tables = {};
    for (const s of stores) {
      try {
        const rows = await new Promise((res, rej) => {
          const tx = db.transaction(s, 'readonly');
          const rq = tx.objectStore(s).getAll();
          rq.onsuccess = () => res(rq.result);
          rq.onerror = () => rej(rq.error);
        });
        tables[s] = rows;
      } catch (e) { tables[s] = '<error: ' + e.message + '>'; }
    }
    out[name] = tables;
    db.close();
  }
  return JSON.stringify(out);
})()
`;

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
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');

  const login = await (await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${ROLE.toLowerCase()}@demo.com`, password: 'password123', role: ROLE }),
  })).json();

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

  await send('Page.navigate', { url: `${APP}${ROUTE}` }, 20000);
  await sleep(12000);

  const raw = await evalJs(DUMP);
  const data = JSON.parse(raw);
  const storeName = Object.keys(data).find((n) => /kisan|farmlink|knx/i.test(n)) || Object.keys(data)[0];
  const tables = data[storeName] || {};

  console.log(`ROLE=${ROLE}  user=${login.user?.id}  db="${storeName}"\n`);
  console.log('table counts:');
  for (const [t, rows] of Object.entries(tables)) {
    if (Array.isArray(rows)) console.log(`  ${t.padEnd(20)} ${rows.length}`);
  }

  const show = (t, n = 5, pick = null) => {
    const rows = tables[t];
    if (!Array.isArray(rows)) return;
    console.log(`\n--- ${t} (${rows.length}) ---`);
    for (const r of rows.slice(0, n)) {
      console.log('  ' + JSON.stringify(pick ? pick(r) : r).slice(0, 220));
    }
  };

  show('fpos', 5);
  show('fpoFarmers', 8);
  show('orders', 6, (o) => ({ id: o.id, num: o.orderNumber, sellerId: o.sellerId, sellerType: o.sellerType, status: o.status, items: (o.items || []).map((i) => i.produceId) }));
  show('produce', 6, (p) => ({ id: p.id, crop: p.cropName, farmerId: p.farmerId, fpoId: p.fpoId, sellerType: p.sellerType, status: p.status }));
} catch (e) {
  console.error('STORE DUMP ERROR:', e.message);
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
