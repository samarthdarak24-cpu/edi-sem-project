import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const b = await chromium.launch({headless:true, executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const p = await b.newPage();
let n=0;
p.on('response', r=>{ if(r.url().includes('5173')){ n++; if(n<60) console.log('RESP', r.status(), r.url().replace('http://localhost:5173','').slice(0,90)); }});
p.on('requestfailed', r=>console.log('REQFAIL', r.url().slice(0,110), r.failure()?.errorText));
p.on('console', m=>{ if(m.type()==='error') console.log('CONSOLE-ERR', m.text().slice(0,200)); });
try { await p.goto('http://localhost:5173/', {waitUntil:'commit', timeout:15000}); } catch(e){ console.log('ERR', e.message.split('\n')[0]); }
await p.waitForTimeout(10000);
console.log('total responses from 5173:', n);
await b.close();
