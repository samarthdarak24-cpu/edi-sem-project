import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'farmer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
await new Promise((r) => setTimeout(r, 3000));
// call the same transport the app uses
const out = await page.evaluate(async () => {
  const t = localStorage.getItem('kn_token') || localStorage.getItem('kisanexus_token');
  const r = await fetch('/api/marketplace?limit=200', { headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t } });
  const j = await r.json();
  const unwrapped = (j && typeof j === 'object' && 'success' in j) ? j.data : j;
  return { status: r.status, ok: r.ok, hasSuccess: 'success' in j, dataKeys: unwrapped && Object.keys(unwrapped).slice(0, 8), listingsLen: Array.isArray(unwrapped?.listings) ? unwrapped.listings.length : 'n/a' };
}).catch((e) => ({ err: String(e) }));
console.log(JSON.stringify(out, null, 1));
await browser.close();
