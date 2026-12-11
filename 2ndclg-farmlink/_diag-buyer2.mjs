import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=4096'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

page.on('crash', () => console.log('!! PAGE CRASH EVENT'));
page.on('pageerror', (e) => console.log('PAGEERR:', String(e.message).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE-ERR:', m.text().slice(0, 300)); });
page.on('response', (r) => {
  if (r.status() >= 400 && !/favicon/.test(r.url())) {
    console.log('HTTP', r.status(), r.request().method(), r.url().replace(API, ''));
  }
});

const resp = await ctx.request.post(API + '/api/auth/login', {
  data: { email: 'buyer@demo.com', password: 'password123' },
});
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);

console.log('--- navigating to buyer dashboard ---');
await page.goto(BASE + '/buyer/dashboard', { waitUntil: 'commit', timeout: 20000 });

for (let i = 0; i < 12; i++) {
  await new Promise((r) => setTimeout(r, 1200));
  try {
    const st = await page.evaluate(() => ({
      len: document.body ? document.body.innerText.length : -1,
      h1: document.querySelector('h1') ? document.querySelector('h1').innerText : null,
    }));
    console.log('t+' + ((i + 1) * 1.2).toFixed(1) + 's', JSON.stringify(st));
    if (st.h1) { console.log('RESOLVED'); break; }
  } catch (e) {
    console.log('t+' + ((i + 1) * 1.2).toFixed(1) + 's EVAL FAIL:', String(e.message).slice(0, 150));
    break;
  }
}
try { await browser.close(); } catch {}
