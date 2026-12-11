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
await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 20000 });
for (const wait of [3000, 5000, 7000, 10000, 15000, 20000]) {
  await new Promise((r) => setTimeout(r, wait === 3000 ? 3000 : wait - 3000));
  const c = await page.evaluate(() => {
    const d = window.__knDb;
    if (!d) return { noGlobal: true };
    return { users: d.users.length, farmers: d.farmers.length, crops: d.crops.length, produce: d.produce.length, orders: d.orders.length, marketPrices: d.marketPrices.length };
  }).catch((e) => ({ err: String(e).slice(0, 120) }));
  console.log('t+' + (wait / 1000) + 's:', JSON.stringify(c));
}
const dom = await page.evaluate(() => ({ hasEmpty: document.body.innerText.includes('No produce added yet'), snippet: document.body.innerText.replace(/\n+/g, ' | ').slice(0, 400) }));
console.log('EMPTY-STATE?', dom.hasEmpty);
console.log('SNIPPET:', dom.snippet);
await browser.close();
