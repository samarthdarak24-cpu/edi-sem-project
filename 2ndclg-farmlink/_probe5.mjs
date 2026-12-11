import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const b = await chromium.launch({headless:true, executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe', args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const p = await b.newPage();
await p.goto('http://localhost:5173/', {waitUntil:'commit', timeout:15000});
for (const ms of [3000,6000,9000,12000]) {
  await p.waitForTimeout(ms===3000?3000:3000);
  const s = await p.evaluate(()=>({rootLen: document.getElementById('root')?.innerHTML.length||0, txt: document.body.innerText.replace(/\s+/g,' ').slice(0,160), raf: typeof requestAnimationFrame}));
  console.log(ms+'ms', JSON.stringify(s));
}
await b.close();
