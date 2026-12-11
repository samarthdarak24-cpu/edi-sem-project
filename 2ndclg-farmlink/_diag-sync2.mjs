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

let authMe = 0, total = 0;
const ep = new Map();
page.on('request', (r) => {
  const u = r.url().replace(API, '').split('?')[0];
  if (!u.startsWith('/api') && !u.startsWith('/auth')) return;
  total++;
  ep.set(u, (ep.get(u) || 0) + 1);
  if (u.includes('/auth/me')) authMe++;
});

const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'buyer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
total = 0; authMe = 0; ep.clear();
console.log('--- goto /buyer/dashboard ---');
try { await page.goto(BASE + '/buyer/dashboard', { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 5000));
console.log('TOTAL api reqs in 5s:', total, '| /auth/me:', authMe);
[...ep.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([u, n]) => console.log('  ' + String(n).padStart(5) + '  ' + u));
try { await browser.close(); } catch {}
