import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const PORT = 9341;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'farmlink-dbg-'));
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'about:blank'], { stdio: 'ignore' });

let ws; const pending = new Map(); let id = 0;
function send(method, params = {}, t = 12000) { const mid = ++id; return new Promise((res, rej) => { pending.set(mid, { res, rej }); try { ws.send(JSON.stringify({ id: mid, method, params })); } catch (e) { pending.delete(mid); rej(e); } setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); rej(new Error('timeout ' + method)); } }, t); }); }
async function evalJs(expr, tries = 12) { let e; for (let i = 0; i < tries; i++) { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, 5000); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result?.value; } catch (err) { e = err; await sleep(300); } } throw e; }
async function goto(path) { await send('Page.navigate', { url: `${APP}${path}` }, 20000); await sleep(2500); }

try {
  let targets = null;
  for (let i = 0; i < 50; i++) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');

  await goto('/login');
  const html = await evalJs(`(() => {
    const inputs = [...document.querySelectorAll('input')].map(i => ({ph: i.placeholder, type: i.type, name: i.name}));
    const btns = [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean);
    return JSON.stringify({ url: location.pathname, inputs, btns });
  })()`);
  console.log('LOGIN PAGE:', html);

  // fill email + password
  await evalJs(`(() => {
    const els=[...document.querySelectorAll('input,textarea,select')];
    const setVal=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:(el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype);Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
    const em=els.find(e=>(e.placeholder||'').includes('Mobile Number or Email'));
    const pw=els.find(e=>(e.placeholder||'').includes('Password'));
    if(em) setVal(em, 'samarth@kisanexus.com');
    if(pw) setVal(pw, 'password123');
    return JSON.stringify({em: !!em, pw: !!pw});
  })()`);
  console.log('FILLED email+password');

  // click Sign In
  const clickRes = await evalJs(`(() => { const els=[...document.querySelectorAll('button')]; const el=els.find(e=>(e.innerText||'').trim().includes('Sign In')); if(!el) return 'NO_SIGNIN'; el.click(); return 'CLICKED_SIGNIN'; })()`);
  console.log('CLICK:', clickRes);

  await sleep(3000);
  const after = await evalJs(`(() => { return JSON.stringify({ url: location.pathname, body: document.body.innerText.slice(0,300) }); })()`);
  console.log('AFTER LOGIN:', after);

  // Is there a token in localStorage?
  const ls = await evalJs(`JSON.stringify({ kn_token: !!localStorage.getItem('kn_token'), kisanexus_token: !!localStorage.getItem('kisanexus_token'), kn_user: !!localStorage.getItem('kn_user') })`);
  console.log('LOCALSTORAGE:', ls);
} catch (e) { console.log('ERR', e.message); }
finally { try { ws?.close(); } catch {} try { if (proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} await sleep(400); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
