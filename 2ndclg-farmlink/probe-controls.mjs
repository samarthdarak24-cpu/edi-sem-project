// Does ANY toast on this page freeze it, or is it specific to the bulk handler?
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173', PORT = 9418;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-x-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,1200', 'about:blank'], { stdio: 'ignore' });
let ws, msgId = 0; const pending = new Map(); const errors = [];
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
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
      errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 500));
    if (m.method === 'Runtime.exceptionThrown')
      errors.push('EXC: ' + (m.params.exceptionDetails?.exception?.description || '').slice(0, 600));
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
  console.log('rows:', await ev(`document.querySelectorAll('[data-testid="order-row"]').length`));
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 8000);
  await sleep(1200);

  // Exercise EVERY control in the bar, one at a time, with short probes.
  const probes = [
    ['invert', `document.querySelectorAll('[data-testid="orders-check-all-bar"] button')[0]`],
    ['clear', `document.querySelector('[data-testid="orders-check-all-clear"]')`],
    ['track', `document.querySelector('[data-testid="orders-bulk-track"]')`],
    ['export', `document.querySelector('[data-testid="orders-bulk-export"]')`],
  ];
  for (const [name, sel] of probes) {
    // re-select all first so the bar exists
    await ev(`(()=>{const h=document.querySelector('[data-testid="orders-check-all"] input');if(h&&!h.checked)h.click();return 1;})()`, 8000).catch(() => {});
    await sleep(900);
    const exists = await ev(`!!(${sel})`, 4000).catch(() => 'TIMEOUT');
    if (!exists || exists === 'TIMEOUT') { console.log(`${name}: control missing/unreachable`); continue; }
    let outcome = 'CLICKED';
    try { await ev(`(()=>{(${sel}).click();return 1;})()`, 4000); }
    catch { outcome = 'FROZE ON CLICK'; }
    await sleep(1500);
    let state = '?';
    try { state = await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`, 4000); }
    catch { state = 'FROZEN'; }
    console.log(`${name.padEnd(8)} click=${outcome.padEnd(15)} state=${state}`);
    if (state === 'FROZEN') { console.log('  >>> FROZEN HERE — remaining controls would never run'); break; }
  }
  console.log('--- errors ---');
  console.log(errors.slice(0, 6).join('\n') || '(none)');
  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
