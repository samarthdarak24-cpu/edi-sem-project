// Focused comparison: per-row UI values vs API values for delivery date + variety.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173'; const API = 'http://localhost:3011';
const PORT = 9428; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const shots = join(process.cwd(), 'buyer-orders-shots');
if (!existsSync(shots)) mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'farmlink-cmp-'));
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'--window-size=1440,1400','about:blank'], { stdio: 'ignore' });
let ws; let msgId = 0; const pending = new Map();
function send(method, params = {}, timeout = 20000) { const id = ++msgId; return new Promise((res, rej) => { pending.set(id, { res, rej }); try { ws.send(JSON.stringify({ id, method, params })); } catch (e) { pending.delete(id); rej(e); return; } setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout ${method}`)); } }, timeout); }); }
async function evalJs(expr, timeout = 20000) { let le; for (let a = 0; a < 3; a += 1) { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, timeout); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval fail'); return r.result?.value; } catch (e) { le = e; if (!/^timeout/.test(e.message)) throw e; await sleep(700); } } throw le; }
async function goto(p, w = 4000) { await send('Page.navigate', { url: APP + p }, 30000); await sleep(w); }
async function waitFor(expr, { tries = 50, gap = 700 } = {}) { for (let i = 0; i < tries; i += 1) { const v = await evalJs(`(()=>{try{return ${expr}}catch{return null}})()`); if (v) return v; await sleep(gap); } return null; }
const login = (email) => `(async()=>{const res=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:${JSON.stringify(email)},password:'password123'})});const j=await res.json();if(!j.token)return 'NO_TOKEN';localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return 'OK:'+j.user.role})()`;

const t = await (await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'buyer@demo.com', password: 'password123' }) })).json();
const orders = (await (await fetch(API + '/api/buyer/orders?limit=50', { headers: { Authorization: 'Bearer ' + t.token } })).json()).data.orders;
const byNum = new Map(orders.map((o) => [o.orderNumber, o]));

try {
  let targets = null;
  for (let i = 0; i < 60; i += 1) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  const page = targets.find((x) => x.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await goto('/login', 2000); console.log('login', await evalJs(login('buyer@demo.com')));
  await goto('/buyer/orders', 7000);
  await waitFor(`document.querySelectorAll('[data-testid="order-row"]').length > 0`);

  const ui = await evalJs(`(() => {
    const clean = (s)=>(s||'').replace(/\\s+/g,' ').trim();
    return [...document.querySelectorAll('[data-testid="order-row"]')].map(r => {
      const tds = [...r.querySelectorAll('td')].map(td => clean(td.textContent));
      const cropTd = r.querySelectorAll('td')[2];
      const cropName = clean(cropTd?.childNodes[0]?.textContent);
      const varietySpan = clean(cropTd?.querySelector('span')?.textContent);
      return { orderNumber: tds[1], cropName, varietySpan, delivery: tds[5], amount: tds[7], payStatus: tds[8] };
    });
  })()`);

  console.log('\norder# | UI varietySpan | API variety | UI delivery | API deliveryDate | API createdAt');
  let varietyBugs = 0; let dateBugs = 0;
  for (const u of ui) {
    const a = byNum.get(u.orderNumber);
    if (!a) continue;
    const av = a.items?.[0]?.crop?.variety ?? null;
    if (av && u.varietySpan !== av) varietyBugs += 1;
    if (!a.deliveryDate && u.delivery && u.delivery !== '—') dateBugs += 1;
    console.log(`${u.orderNumber} | ${JSON.stringify(u.varietySpan)} | ${JSON.stringify(av)} | ${JSON.stringify(u.delivery)} | ${a.deliveryDate} | ${a.createdAt.slice(0,10)}`);
  }
  console.log(`\nRows where API has a variety but the UI cell does not show it: ${varietyBugs}/22`);
  console.log(`Rows showing a date while API deliveryDate is null (createdAt leak): ${dateBugs}/22`);

  // Supplier column = raw farmer cuid?
  const sup = await evalJs(`(() => {
    const clean=(s)=>(s||'').replace(/\\s+/g,' ').trim();
    return [...document.querySelectorAll('[data-testid="order-row"]')].map(r=>clean(r.querySelectorAll('td')[4]?.textContent));
  })()`);
  const cuids = sup.filter((s) => /^c[a-z0-9]{24}$/.test(s));
  console.log(`\nSupplier column raw-cuid count: ${cuids.length}/22 (sample: ${cuids.slice(0,2).join(',')})`);
} catch (e) { console.log('ERR', e.message); }
finally { try { ws?.close(); } catch {} try { proc.kill(); } catch {} await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
process.exit(0);
