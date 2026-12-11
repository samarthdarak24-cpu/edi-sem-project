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

// Count all console msgs matching our emit trace, grouped
let emitCount = 0;
const lines = new Map();
page.on('console', (m) => {
  const t = m.text();
  if (!t.includes('[SystemProvider setVersion]')) return;
  emitCount++;
  const ls = t.split('\n');
  const key = ls.slice(1, 9).map((x) => x.replace(/^at /, '').replace(/\?t=\d+/, '').replace('http://localhost:5173/src/', '').slice(0, 60)).join(' | ');
  lines.set(key, (lines.get(key) || 0) + 1);
});

const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'buyer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
try { await page.goto(BASE + '/buyer/dashboard', { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 5000));
console.log('TOTAL emits:', emitCount);
console.log('\nTOP EMIT SOURCES:');
[...lines.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([k, n]) => console.log('  ' + String(n).padStart(5) + '  ' + k));
try { await browser.close(); } catch {}
