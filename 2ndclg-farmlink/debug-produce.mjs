import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const API = 'http://localhost:3011';
const PORT = 9342;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CANDIDATES = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe','C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'];
const chrome = CANDIDATES.find((c) => existsSync(c));
const profile = mkdtempSync(join(tmpdir(), 'farmlink-p-'));
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox','--no-first-run','--disable-extensions',`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,'about:blank'], { stdio: 'ignore' });
let ws; const pending = new Map(); let id = 0;
function send(m, p = {}, t = 12000) { const mid = ++id; return new Promise((res, rej) => { pending.set(mid, { res, rej }); try { ws.send(JSON.stringify({ id: mid, method: m, params: p })); } catch (e) { pending.delete(mid); rej(e); } setTimeout(() => { if (pending.has(mid)) { pending.delete(mid); rej(new Error('timeout ' + m)); } }, t); }); }
async function evalJs(expr, tries = 12) { let e; for (let i = 0; i < tries; i++) { try { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, 5000); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result?.value; } catch (err) { e = err; await sleep(300); } } throw e; }
async function goto(path) { await send('Page.navigate', { url: `${APP}${path}` }, 20000); await sleep(2500); }
const shot = async (n) => { try { const b = await send('Page.captureScreenshot', { format: 'png' }); if (b?.result?.data) writeFileSync(`/c/Users/darak/Downloads/farmlink/flow-shots/${n}.png`, Buffer.from(b.result.data, 'base64')); } catch {} };
const consoleErrors = [];
async function loginFarmer() {
  await goto('/login');
  for (let i=0;i<25;i++){ if(await evalJs("!!document.querySelector('input[placeholder*=\"Mobile Number\"]')").catch(()=>false)) break; await sleep(300);}
  await sleep(400);
  await evalJs(`(() => { const els=[...document.querySelectorAll('input,textarea,select')]; const sv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:(el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype);Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}; const em=els.find(e=>(e.placeholder||'').includes('Mobile Number or Email')); const pw=els.find(e=>(e.placeholder||'').includes('Password')); if(em)sv(em,'samarth@kisanexus.com'); if(pw)sv(pw,'password123'); })()`);
  await sleep(250);
  await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').trim().includes('Sign In')); if(b)b.click(); })()`);
  for (let i=0;i<30;i++){ await sleep(500); if((await evalJs('location.pathname')).includes('dashboard')) break; }
}

(async () => {
  let targets = null;
  for (let i = 0; i < 50; i++) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {} }
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.method === 'Runtime.exceptionThrown') { const d = m.params?.exceptionDetails || {}; consoleErrors.push(String(d.exception?.description || d.exception?.value || d.text || '').split('\n')[0].slice(0,300)); } if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } });
  await send('Page.enable'); await send('Runtime.enable');

  // token for API checks
  const lr = await fetch(`${API}/api/auth/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email:'samarth@kisanexus.com', password:'password123' })});
  const lt = (await lr.json()).token;
  const countListings = async () => { const r = await fetch(`${API}/api/farmer/produce`, { headers:{ Authorization:`Bearer ${lt}` }}); const j = await r.json(); return Array.isArray(j.data)?j.data.length:(j.data?.listings?.length??0); };

  await loginFarmer();
  await goto('/farmer/produce');
  const before = await countListings();
  console.log('BEFORE listings:', before);
  await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').includes('Add Produce')); if(b)b.click(); })()`);
  await sleep(1000);
  await shot('farmer-modal');
  const modalInfo = await evalJs(`(() => {
    const inputs=[...document.querySelectorAll('input,select,textarea')].map(i=>({ph:i.placeholder, val:i.value, type:i.type}));
    const btns=[...document.querySelectorAll('button')].map(b=>b.innerText.trim()).filter(Boolean);
    return JSON.stringify({inputs, btns});
  })()`);
  console.log('MODAL:', modalInfo);
  // fill location, quantity, price
  await evalJs(`(() => { const els=[...document.querySelectorAll('input,textarea,select')]; const sv=(el,v)=>{const p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:(el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype);Object.getOwnPropertyDescriptor(p,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}; const f=(s)=>els.find(e=>(e.placeholder||'').includes(s)); if(f('Nashik'))sv(f('Nashik'),'Pune'); if(f('2500'))sv(f('2500'),'300'); if(f('2800'))sv(f('2800'),'1200'); })()`);
  await sleep(400);
  await shot('farmer-modal-filled');
  const afterFill = await evalJs(`JSON.stringify([...document.querySelectorAll('input,textarea,select')].map(i=>({ph:i.placeholder,val:i.value})))`);
  console.log('AFTER FILL:', afterFill);
  const clicked = await evalJs(`(() => { const b=[...document.querySelectorAll('button')].find(x=>(x.innerText||'').includes('Publish Produce')); if(!b)return 'NO_PUBLISH'; b.click(); return 'CLICKED_PUBLISH'; })()`);
  console.log('CLICK PUBLISH:', clicked);
  await sleep(2500);
  await shot('farmer-after-publish');
  const after = await countListings();
  console.log('AFTER listings:', after);
  const body = await evalJs('document.body.innerText.slice(0,500)');
  console.log('BODY:', body);
  console.log('CONSOLE ERRORS:', consoleErrors.slice(0,8).join(' || ') || 'none');
})().catch(e=>console.log('ERR', e.message)).finally(() => { try { ws?.close(); } catch {} try { if (proc.pid) spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} setTimeout(()=>{ try { rmSync(profile, { recursive: true, force: true }); } catch {} }, 400); });
