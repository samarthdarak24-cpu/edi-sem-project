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
try { await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 12000));
const dom = await page.evaluate(() => ({
  h1: document.querySelector('h1')?.innerText,
  bodyText: document.body.innerText.slice(0, 700),
  tables: document.querySelectorAll('table').length,
  rows: document.querySelectorAll('tbody tr').length,
}));
console.log('h1:', dom.h1);
console.log('tables:', dom.tables, 'rows:', dom.rows);
console.log('--- body ---');
console.log(dom.bodyText);
await page.screenshot({ path: '_shots/chk2_farmer_produce.png', fullPage: false });
await browser.close();
