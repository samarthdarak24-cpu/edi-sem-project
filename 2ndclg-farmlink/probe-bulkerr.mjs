// Capture the full BulkError that the bulk-export click raises.
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173', PORT = 9417;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'probe-e-'));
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
    if (m.method === 'Runtime.consoleAPICalled') {
      const txt = (m.params.args || []).map((a) => a.value ?? a.description ?? JSON.stringify(a.preview ?? '')).join(' | ');
      logs.push(`[${m.params.type}] ` + txt.slice(0, 2000));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      logs.push('EXCEPTION: ' + (d?.exception?.description || d?.text || JSON.stringify(d)).slice(0, 2000));
    }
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
  await ev(`document.querySelector('[data-testid="orders-check-all"] input').click()`, 8000);
  await sleep(1000);
  logs.length = 0;

  try { await ev(`(()=>{document.querySelector('[data-testid="orders-bulk-export"]').click();return 1;})()`, 5000); }
  catch (e) { console.log('(click call timed out, as expected)'); }
  await sleep(9000); // give the renderer time to settle

  console.log('=== LOGS CAPTURED DURING CLICK ===');
  logs.slice(0, 12).forEach((l) => console.log(l + '\n---'));
  try { console.log('recovered?', await ev(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`, 5000)); }
  catch (e) { console.log('still frozen after 9s'); }
  proc.kill(); process.exit(0);
}
main().catch((e) => { console.error('ERR', e.message); try { proc.kill(); } catch {} process.exit(1); });
