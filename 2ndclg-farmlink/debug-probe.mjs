import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const API = 'http://localhost:3011';
const PORT = 9339;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find((c) => existsSync(c));

const profile = mkdtempSync(join(tmpdir(), 'fl-dbg-'));
const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--disable-extensions', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let ws; const pending = new Map(); let id = 0;
function send(m, p = {}, t = 10000) { const mid = ++id; return new Promise((res, rej) => { pending.set(mid, { res, rej }); try { ws.send(JSON.stringify({ id: mid, method: m, params: p })); } catch (e) { pending.delete(mid); rej(e); } setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); rej(new Error('timeout ' + m)); } }, t); }); }
async function ev(expr, o = {}) { let l; for (let i = 0; i < 14; i++) { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, o.timeoutMs || 5000); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result?.value; } catch (e) { l = e; await sleep(350); } } throw l; }
async function goto(p, min = 60) { let t = ''; for (let a = 0; a < 3; a++) { try { await send('Page.navigate', { url: `${APP}${p}` }, 20000); } catch {} const dl = Date.now() + 30000; while (Date.now() < dl) { await sleep(650); try { t = String(await ev('document.body?document.body.innerText:""', { timeoutMs: 4000 }) || ''); if (t.length >= min) return t; } catch {} } } return t; }

try {
  let tg = null; for (let i = 0; i < 40; i++) { await sleep(500); try { tg = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (tg?.length) break; } catch {} }
  const pg = tg.find((t) => t.type === 'page') ?? tg[0];
  ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  ws.addEventListener('message', (e) => { let m; try { m = JSON.parse(e.data); } catch {} if (m?.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await goto('/login', 10);

  // FARMER produce modal inspection
  const fl = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'farmer@demo.com', password: 'password123', role: 'FARMER' }) })).json();
  const ul = JSON.stringify(JSON.stringify({ id: fl.token, email: 'farmer@demo.com', role: 'FARMER' }));
  await ev(`(()=>{localStorage.setItem('kisanexus_token',${JSON.stringify(fl.token)});localStorage.setItem('kn_token',${JSON.stringify(fl.token)});localStorage.setItem('kisanexus_user',${ul});localStorage.setItem('kn_user',${ul});localStorage.setItem('kisanexus_mode','live');return true;})()`);
  await goto('/farmer/produce', 300);
  await ev(`(()=>{[...document.querySelectorAll('button')].find(b=>(b.innerText||'').includes('Add Produce')).click();return true;})()`);
  await sleep(1000);
  const modalHtml = await ev(`(()=>{const dlg=document.querySelector('[role=dialog]')||[...document.querySelectorAll('div')].find(d=>(d.innerText||'').includes('Publish Produce'));if(!dlg)return 'NO_DIALOG';const ins=[...dlg.querySelectorAll('input,select,textarea')].map(e=>e.tagName+' ph='+JSON.stringify(e.placeholder)+' val='+JSON.stringify(e.value));return ins.join('\\n');})()`);
  console.log('--- FARMER modal inputs ---\n' + modalHtml);

  // BUYER place order inspection
  const bl = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'buyer@demo.com', password: 'password123', role: 'BUYER' }) })).json();
  const ul2 = JSON.stringify(JSON.stringify({ id: bl.token, email: 'buyer@demo.com', role: 'BUYER' }));
  await ev(`(()=>{localStorage.setItem('kisanexus_token',${JSON.stringify(bl.token)});localStorage.setItem('kn_token',${JSON.stringify(bl.token)});localStorage.setItem('kisanexus_user',${ul2});localStorage.setItem('kn_user',${ul2});localStorage.setItem('kisanexus_mode','live');return true;})()`);
  await goto('/buyer/marketplace', 400);
  const buyClick = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>(b.innerText||'').includes('Buy Now'));if(!b)return 'NO_BUYNOW';b.click();return 'CLICKED';})()`);
  await sleep(1000);
  const mHtml = await ev(`(()=>{const dlg=document.querySelector('[role=dialog]')||[...document.querySelectorAll('div')].find(d=>(d.innerText||'').includes('Confirm Order'));if(!dlg)return 'NO_DIALOG';const ins=[...dlg.querySelectorAll('input,select,textarea')].map(e=>e.tagName+' ph='+JSON.stringify(e.placeholder)+' val='+JSON.stringify(e.value));return ins.join('\\n');})()`);
  console.log('--- BUYER modal inputs ---\n' + mHtml);
  // Fill and confirm
  const fillLoc = await ev(`(()=>{const el=[...document.querySelectorAll('input,textarea,select')].find(e=>(e.placeholder||'').includes('Mumbai')||(e.placeholder||'').includes('Delivery'));if(!el)return 'NO_LOC';const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(el,'Mumbai, Maharashtra');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return 'OK';})()`);
  const fillQty = await ev(`(()=>{const el=document.querySelector('input[type=number]');if(!el)return 'NO_QTY';const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(el,'200');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return 'OK';})()`);
  const conf = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>(b.innerText||'').includes('Confirm Order'));if(!b)return 'NO_CONF';b.click();return 'CLICKED';})()`);
  await sleep(2500);
  const after = await ev(`(()=>{const dlg=document.querySelector('[role=dialog]')||document.body;return (dlg.innerText||'').slice(0,400);})()`);
  console.log('--- BUYER after confirm (modal/text) ---\n' + after);
  console.log('fillLoc=' + fillLoc + ' fillQty=' + fillQty + ' conf=' + conf);
} catch (e) {
  console.log('FATAL: ' + e.message);
} finally {
  try { ws?.close(); } catch {}
  try { if (proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  await sleep(400); try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
