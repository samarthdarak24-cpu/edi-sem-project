// Minimal headless-Chrome probe: does the app actually render?
// Isolates "the SPA hangs in headless Chrome" from "render-verify's navigation
// handling is flaky". Prints body text length, a sample, and any console errors.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const ROUTE = process.argv[2] || '/login';
const PORT = Number(process.env.CDP_PORT || 9334);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) throw new Error('no chrome found');

const profile = mkdtempSync(join(tmpdir(), 'farmlink-probe-'));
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
    ws.send(JSON.stringify({ id: mid, method, params }));
    setTimeout(() => {
      if (pending.has(mid)) { pending.delete(mid); reject(new Error(`timeout: ${method}`)); }
    }, timeoutMs);
  });
}

try {
  let targets = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await r.json();
      if (targets?.length) break;
    } catch {}
  }
  if (!targets?.length) throw new Error('debugger never came up');

  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description).join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params?.exceptionDetails || {};
      const desc = d.exception?.description || d.exception?.value || d.text || '';
      consoleErrors.push(String(desc).split('\n').slice(0, 3).join(' | ').slice(0, 300));
    }
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');

  console.log(`navigating to ${APP}${ROUTE} ...`);
  await send('Page.navigate', { url: `${APP}${ROUTE}` });

  // Wait a fixed settle time, then read once. (Breaking as soon as any text
  // appears would sample the preloader and tell us nothing about the real page.)
  const settleMs = Number(process.env.SETTLE_MS || 15000);
  await sleep(settleMs);

  let text = '';
  try {
    const expr = process.env.EVAL || 'document.body ? document.body.innerText : ""';
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }, 8000);
    const value = r.result?.value;
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch (e) {
    console.log(`  read failed: ${e.message}`);
  }

  console.log(`\nbody text length: ${text.length}`);
  console.log(`full text: ${text.replace(/\s+/g, ' ').slice(0, 1200)}`);
  console.log(`console errors: ${consoleErrors.length}`);
  consoleErrors.slice(0, 8).forEach((e) => console.log('  - ' + String(e).slice(0, 160)));
  console.log(text.length > 50 ? '\nRESULT: app renders in headless Chrome' : '\nRESULT: app did NOT render');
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
