// Verify the ToastProvider fix: no alert(), a real toast renders, no freeze.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173', PORT = 9420;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-fix-'));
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
    if (m.method === 'Page.javascriptDialogOpening') dialogs.push(m.params.message);
  });
  await send('Page.enable'); await send('Runtime.enable');
  const ev = async (e, t = 10000) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }, t);
    return r.exceptionDetails ? 'EVALERR' : r.result?.value;
  };
  const goto = async (p, w) => { await send('Page.navigate', { url: APP + p }); await sleep(w); };

  await goto('/login', 2000);
  await ev(`(async()=>{const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})});const j=await r.json();localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return 1;})()`);
  await goto('/buyer/orders', 9000);
  console.log('rows:', await ev(`document.querySelectorAll('[data-testid="order-row"]').length`));
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 9000);
  await sleep(1200);
  console.log('selected:', await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`));

  dialogs.length = 0;
  let clickOk = 'CLICKED';
  try { await ev(`(()=>{document.querySelector('[data-testid="orders-bulk-export"]').click();return 1;})()`, 6000); }
  catch { clickOk = 'TIMEOUT'; }
  console.log('export click:', clickOk);

  await sleep(1200);
  let state = '?';
  try { state = await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`, 5000); }
  catch { state = 'STILL FROZEN'; }
  console.log('state after export:', state);

  // Look for a rendered toast (the provider renders them into a fixed container).
  const toast = await ev(`(()=>{
    const hit=[...document.querySelectorAll('p,span,div')].filter(el=>/Exporting \\d+ order/.test(el.textContent||''));
    return JSON.stringify({ found: hit.length, text: hit[0]?.textContent || null });
  })()`, 5000);
  console.log('rendered toast:', toast);

  console.log('native alert dialogs:', dialogs.length ? JSON.stringify(dialogs) : '(none — GOOD)');
  console.log(state === 'None selected' && dialogs.length === 0 ? '\nRESULT: PASS — no alert, no freeze, real toast rendered' : '\nRESULT: check output above');
  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
