// Confirm: is it the toast re-render, and does it loop?
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173', PORT = 9416;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-t-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });
let ws, msgId = 0; const pending = new Map(); const logs = [];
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
    if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails?.exception?.description || '').slice(0, 400));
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
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 8000);
  await sleep(1000);

  // Instrument: count renders via a MutationObserver to detect a re-render storm.
  await ev(`(()=>{window.__mc=0;const o=new MutationObserver(m=>{window.__mc+=m.length;});o.observe(document.body,{childList:true,subtree:true,characterData:true});window.__obs=o;return 'watching';})()`);
  console.log('observer armed');

  // Fire ONLY the toast path: click bulk-export but observe responsiveness.
  try {
    console.log('click:', await ev(`(()=>{document.querySelector('[data-testid="orders-bulk-export"]').click();return 'CLICKED';})()`, 5000));
  } catch (e) { console.log('CLICK FROZE:', e.message); }

  await sleep(1500);
  for (let i = 1; i <= 6; i += 1) {
    await sleep(900);
    try {
      const st = await ev(`JSON.stringify({mc:window.__mc, state:document.querySelector('[data-testid="orders-check-all-state"]')?.textContent, rows:document.querySelectorAll('[data-testid="order-row"]').length})`, 3500);
      console.log(`  t+${(i * 0.9).toFixed(1)}s:`, st);
    } catch (e) { console.log(`  t+${(i * 0.9).toFixed(1)}s: FROZEN (${e.message})`); }
  }
  console.log('--- console ---');
  console.log(logs.filter((l) => /error|warn|EXC|Maximum|depth/i.test(l)).slice(0, 10).join('\n') || '(no errors)');
  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
