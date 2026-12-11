// Isolate the freeze: does the TOAST alone freeze it, or clearSelection, or both?
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const PORT = 9415;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-iso-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });

let ws, msgId = 0; const pending = new Map();
function send(method, params = {}, timeout = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout(${timeout})`)); } }, timeout);
  });
}
async function main() {
  await sleep(2500);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
  });
  await send('Page.enable'); await send('Runtime.enable');
  const ev = async (e, t = 12000) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, t);
    return r.exceptionDetails ? 'ERR' : r.result?.value;
  };
  const goto = async (p, w) => { await send('Page.navigate', { url: APP + p }); await sleep(w); };

  await goto('/login', 1800);
  await ev(`(async()=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})});const j=await r.json();localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return 1;})()`);
  await goto('/buyer/orders', 8000);
  console.log('rows:', await ev(`document.querySelectorAll('[data-testid="order-row"]').length`));

  // --- TEST 1: click "Clear" (clearSelection ONLY, no toast) ---
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 8000);
  await sleep(1200);
  console.log('A. selected:', await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`));
  const clearBtn = await ev(`!!document.querySelector('[data-testid="orders-check-all-clear"]')`);
  console.log('   clear button present:', clearBtn);
  try {
    console.log('   clicking clear...', await ev(`(()=>{const b=document.querySelector('[data-testid="orders-check-all-clear"]');b.click();return 'CLICKED';})()`, 6000));
  } catch (e) { console.log('   CLEAR FROZE:', e.message); }
  await sleep(900);
  try { console.log('   after clear:', await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`, 4000)); }
  catch (e) { console.log('   post-clear probe TIMEOUT:', e.message); }

  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
