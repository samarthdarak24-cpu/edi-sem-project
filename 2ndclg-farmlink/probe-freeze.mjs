// Does clicking the orders "Export" bulk button actually freeze the renderer?
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const PORT = 9414;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-freeze-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,1200', 'about:blank',
], { stdio: 'ignore' });

let ws, msgId = 0;
const pending = new Map();
function send(method, params = {}, timeout = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout(${timeout}) ${method}`)); } }, timeout);
  });
}

async function main() {
  await sleep(2500);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    }
  });
  await send('Page.enable'); await send('Runtime.enable');

  const ev = async (expr, timeout = 15000) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, timeout);
    if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  const goto = async (p, w) => { await send('Page.navigate', { url: APP + p }); await sleep(w); };

  await goto('/login', 2000);
  console.log('login:', await ev(`(async()=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})});const j=await r.json();localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return j.user.role;})()`));

  await goto('/buyer/orders', 8000);
  console.log('rows:', await ev(`document.querySelectorAll('[data-testid="order-row"]').length`));

  // select all
  await ev(`(()=>{const el=document.querySelector('[data-testid="orders-check-all"] input');el.click();return 'ok';})()`);
  await sleep(1200);
  console.log('state after select-all:', await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`));

  // Now click the bulk export button and probe responsiveness with SHORT timeouts
  console.log('clicking bulk export...');
  const clickResult = await ev(`(()=>{const b=document.querySelector('[data-testid="orders-bulk-export"]');if(!b)return 'NO_BUTTON';b.click();return 'CLICKED';})()`, 8000);
  console.log('click result:', clickResult);

  for (let i = 1; i <= 8; i += 1) {
    await sleep(700);
    let probe;
    try {
      probe = await ev(`({state: document.querySelector('[data-testid="orders-check-all-state"]')?.textContent, toasts: document.querySelectorAll('[role="status"],.toast,[data-sonner-toast]').length, body: document.body.children.length})`, 3000);
    } catch (e) {
      probe = 'TIMEOUT: ' + e.message;
    }
    console.log(`  t+${(i * 0.7).toFixed(1)}s:`, JSON.stringify(probe));
  }

  proc.kill();
  process.exit(0);
}
main().catch((e) => { console.error('PROBE ERROR', e.message); try { proc.kill(); } catch {} process.exit(1); });
