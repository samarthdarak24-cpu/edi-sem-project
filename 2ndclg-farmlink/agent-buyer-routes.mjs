// Route sweep for payments/procurement/suppliers/requirements.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const APP = 'http://localhost:5173'; const PORT = 9430; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const shots = join(process.cwd(), 'buyer-orders-shots');
if (!existsSync(shots)) mkdirSync(shots, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'farmlink-r-'));
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'--window-size=1440,1400','about:blank'], { stdio: 'ignore' });
let ws; let msgId = 0; const pending = new Map();
function send(m, p = {}, t = 20000) { const id = ++msgId; return new Promise((res, rej) => { pending.set(id, { res, rej }); try { ws.send(JSON.stringify({ id, method: m, params: p })); } catch (e) { pending.delete(id); rej(e); return; } setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error('timeout ' + m)); } }, t); }); }
async function evalJs(expr, t = 20000) { let le; for (let a = 0; a < 3; a += 1) { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, t); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'fail'); return r.result?.value; } catch (e) { le = e; if (!/^timeout/.test(e.message)) throw e; await sleep(700); } } throw le; }
async function goto(p, w = 6000) { await send('Page.navigate', { url: APP + p }, 30000); await sleep(w); }
async function waitFor(expr, { tries = 40, gap = 700 } = {}) { for (let i = 0; i < tries; i += 1) { const v = await evalJs(`(()=>{try{return ${expr}}catch{return null}})()`); if (v) return v; await sleep(gap); } return null; }
const login = (email) => `(async()=>{const res=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:${JSON.stringify(email)},password:'password123'})});const j=await res.json();if(!j.token)return 'NO_TOKEN';localStorage.setItem('kn_token',j.token);localStorage.setItem('kisanexus_token',j.token);localStorage.setItem('kisanexus_user',JSON.stringify(j.user));return 'OK:'+j.user.role})()`;

try {
  let targets = null;
  for (let i = 0; i < 60; i += 1) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  const page = targets.find((x) => x.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');
  await goto('/login', 2000); await evalJs(login('buyer@demo.com'));

  for (const route of ['/buyer/payments', '/buyer/procurement', '/buyer/suppliers', '/buyer/requirements']) {
    await goto(route, 6500);
    await sleep(1500);
    const info = await evalJs(`(() => {
      const clean=(s)=>(s||'').replace(/\\s+/g,' ').trim();
      const isCuid=(s)=>/^c[a-z0-9]{24}$/.test(s);
      const bad={};
      for (const n of [...document.querySelectorAll('td,li,.chip,span,p,h3,h4,div')]) {
        const t=clean(n.textContent); if(!t||t.length>50) continue;
        let k=null;
        if(/\\bNaN\\b/.test(t))k='NaN'; else if(/\\bundefined\\b/.test(t))k='undefined';
        else if(/\\[object Object\\]/.test(t))k='obj'; else if(isCuid(t))k='cuid';
        else if(t==='—'||t==='-')k='dash';
        if(k){(bad[k]=bad[k]||[]);if(bad[k].length<3)bad[k].push(t);}
      }
      const rows=[...document.querySelectorAll('tbody tr')].map(r=>clean(r.textContent).slice(0,140));
      const heads=[...document.querySelectorAll('thead th')].map(h=>clean(h.textContent));
      return { path:location.pathname, onLogin:location.pathname.includes('login'), hasTable:!!document.querySelector('table'), rowCount:rows.length, heads, rows:rows.slice(0,4), bad };
    })()`);
    console.log(`\n=== ${route} -> ${info.path} onLogin=${info.onLogin} table=${info.hasTable} rows=${info.rowCount} ===`);
    console.log(`headers: ${JSON.stringify(info.heads)}`);
    for (const r of info.rows) console.log(`  row: ${r}`);
    console.log(`garbage: ${JSON.stringify(info.bad)}`);
    try { const r = await send('Page.captureScreenshot', { format: 'png' }, 30000); writeFileSync(join(shots, 'route' + route.replace(/\//g, '_') + '.png'), Buffer.from(r.data, 'base64')); } catch {}
  }
} catch (e) { console.log('ERR', e && e.message); }
finally { try { ws?.close(); } catch {} try { proc.kill(); } catch {} await sleep(300); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
process.exit(0);
