import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const b = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-features=DialMediaRouteProvider'] });
const p = await b.newPage();
p.on('console', m => console.log('CONSOLE', m.type(), m.text().slice(0, 200)));
p.on('pageerror', e => console.log('PAGEERR', String(e).slice(0, 300)));
p.on('requestfailed', r => console.log('REQFAIL', r.url().slice(0, 120), r.failure()?.errorText));
try {
  const r = await p.goto('http://localhost:5173/', { waitUntil: 'commit', timeout: 15000 });
  console.log('commit status', r?.status());
  await p.waitForTimeout(6000);
  console.log('URL', p.url());
  const t = await p.evaluate(() => ({ txt: document.body.innerText.slice(0, 200), html: document.getElementById('root')?.innerHTML.length }));
  console.log('STATE', JSON.stringify(t));
} catch (e) { console.log('ERR', e.message.split('\n')[0]); }
await b.close();
