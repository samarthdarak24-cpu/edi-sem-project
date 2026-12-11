import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR:', String(e.message).slice(0, 300)));
const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'farmer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
// force a fresh sync through the app's own module graph
await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 20000 });
await new Promise((r) => setTimeout(r, 10000));
const out = await page.evaluate(async () => {
  const store = await import('/src/system/store.ts');
  const db = store.db;
  return {
    users: db.users.length, farmers: db.farmers.length, farms: db.farms.length,
    crops: db.crops.length, produce: db.produce.length,
    orders: db.orders.length, marketPrices: db.marketPrices.length,
    shipments: db.shipments.length, notifications: db.notifications.length,
  };
}).catch((e) => ({ err: String(e).slice(0, 200) }));
console.log('STORE COUNTS:', JSON.stringify(out));

// Also ask the app to run a sync explicitly and report the result
const syncRes = await page.evaluate(async () => {
  const bs = await import('/src/system/backend-sync.ts');
  const store = await import('/src/system/store.ts');
  const r = await bs.syncNow();
  return { result: r, produce: store.db.produce.length, crops: store.db.crops.length, farms: store.db.farms.length };
}).catch((e) => ({ err: String(e).slice(0, 300) }));
console.log('MANUAL SYNC:', JSON.stringify(syncRes).slice(0, 1400));
await browser.close();
