import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
import fs from 'node:fs';
const P = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe'];
console.log('chrome candidates:', JSON.stringify(P.map(p => [p, fs.existsSync(p)])));
const b = await chromium.launch({ headless: true, executablePath: P.find(p => fs.existsSync(p)), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
const c = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await c.newPage();
p.on('requestfailed', r => console.log('REQFAIL', r.url(), r.failure()?.errorText));
try {
  const r = await p.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 20000 });
  console.log('status', r?.status(), 'url', p.url());
  await p.waitForTimeout(3000);
  const t = await p.evaluate(() => document.body.innerText.slice(0, 300));
  console.log('BODY:', JSON.stringify(t));
} catch (e) { console.log('ERR', e.message); }
await b.close();
