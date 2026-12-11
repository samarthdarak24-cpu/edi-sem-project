import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE='http://localhost:5173', API='http://localhost:3011';
const browser = await chromium.launch({ headless:true, executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox','--disable-gpu'] });
const ctx = await browser.newContext({ viewport:{width:1440,height:900} });
const page = await ctx.newPage();
const perr=[], cerr=[], bad=[];
page.on('pageerror', e=>perr.push(String(e.message).slice(0,300)));
page.on('console', m=>{ if(m.type()==='error') cerr.push(m.text().slice(0,300)); });
page.on('response', r=>{ if(r.status()>=400 && !/favicon/.test(r.url())) bad.push(r.status()+' '+r.request().method()+' '+r.url().replace(API,'')); });
// step 1: bare load
await page.goto(BASE, {waitUntil:'domcontentloaded', timeout:15000});
console.log('step1 bare load OK');
// step 2: login via API
const resp = await ctx.request.post(API+'/api/auth/login', { data:{ email:'buyer@demo.com', password:'password123' } });
const body = await resp.json();
console.log('login status', resp.status(), 'token?', !!body.token);
await page.evaluate(d=>{ localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token); localStorage.setItem('kisanexus_user', JSON.stringify(d.user)); }, body);
console.log('localStorage set');
// step 3: navigate
try { await page.goto(BASE+'/buyer/dashboard', {waitUntil:'domcontentloaded', timeout:20000}); console.log('step3 goto OK'); }
catch(e){ console.log('step3 goto FAIL', String(e.message).slice(0,200)); }
await page.waitForTimeout(3000);
console.log('url:', page.url());
console.log('bodyLen:', await page.evaluate(()=>document.body.innerText.length));
console.log('h1:', await page.evaluate(()=>document.querySelector('h1')?.innerText ?? null));
console.log('pageErrors:', JSON.stringify(perr.slice(0,5),null,1));
console.log('consoleErrors:', JSON.stringify(cerr.filter(x=>!/favicon|DevTools|WebSocket|HMR/i.test(x)).slice(0,5),null,1));
console.log('badResponses:', JSON.stringify(bad.slice(0,10),null,1));
await browser.close();
