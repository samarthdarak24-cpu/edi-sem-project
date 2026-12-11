import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

let n = 0;
page.on('console', (m) => {
  const t = m.text();
  if (t.includes('[SystemProvider setVersion]')) {
    n++;
    if (n <= 3) {
      console.log('\n=== emit #' + n + ' triggered setVersion ===');
      console.log(t.replace('[SystemProvider setVersion]', '').split('\n').slice(0, 10).join('\n'));
    }
  }
});

const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'buyer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
console.log('--- goto /buyer/dashboard ---');
try { await page.goto(BASE + '/buyer/dashboard', { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 5000));
console.log('\nTOTAL emit->setVersion in 5s:', n);
try { await browser.close(); } catch {}
