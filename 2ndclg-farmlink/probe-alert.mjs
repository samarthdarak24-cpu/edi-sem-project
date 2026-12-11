// Confirm the freeze is a native alert() dialog (because ToastProvider is unmounted).
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173', PORT = 9419;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-a-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });
let ws, msgId = 0; const pending = new Map(); const dialogs = [];
function send(m, p = {}, t = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => { pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method: m, params: p }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout(${t})`)); } }, t); });
}
async function main() {
  await sleep(2500);
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    // THE KEY SIGNAL: Page.javascriptDialogOpening fires when alert()/confirm() opens
    if (m.method === 'Page.javascriptDialogOpening') {
      dialogs.push({ type: m.params.type, message: m.params.message });
    }
  });
  await send('Page.enable'); await send('Runtime.enable');
  const ev = async (e, t = 10000) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, t);
    return r.exceptionDetails ? 'EVALERR' : r.result?.value;
  };
  const goto = async (p, w) => { await send('Page.navigate', { url: APP + p }); await sleep(w); };

  await goto('/login', 1800);
  await ev(`(async()=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})});const j=await r.json();localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return 1;})()`);
  await goto('/buyer/orders', 8000);
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 8000);
  await sleep(1200);
  console.log('rows:', await ev(`document.querySelectorAll('[data-testid="order-row"]').length`));

  // Mount check: is a toast container present anywhere in the DOM?
  const container = await ev(`(()=>{
    const fixed=[...document.querySelectorAll('div.fixed')].map(d=>d.className);
    return JSON.stringify({fixedDivs:fixed.slice(0,6)});
  })()`);
  console.log('fixed containers:', container);

  dialogs.length = 0;
  try { await ev(`(()=>{document.querySelector('[data-testid="orders-bulk-export"]').click();return 1;})()`, 4000); }
  catch { console.log('(click evaluation blocked — expected if a modal opened)'); }
  await sleep(1500);

  console.log('=== JS DIALOGS OPENED ===');
  console.log(dialogs.length ? JSON.stringify(dialogs, null, 1) : '(none captured)');

  // If a dialog is open, dismissing it should un-freeze the renderer.
  if (dialogs.length) {
    console.log('dismissing dialog via Page.handleJavaScriptDialog...');
    try {
      await send('Page.handleJavaScriptDialog', { accept: true }, 5000);
      await sleep(1200);
      const recovered = await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`, 5000);
      console.log('after dismiss, state =', recovered, recovered === 'None selected' ? 'OK — RECOVERED, confirming alert() was the freeze' : '');
    } catch (e) { console.log('dismiss failed:', e.message); }
  }
  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
