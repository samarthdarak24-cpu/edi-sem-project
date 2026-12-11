import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERR:', String(e.message).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|DevTools|WebSocket|HMR/i.test(m.text())) console.log('CONSOLE:', m.text().slice(0, 200)); });
const r = await ctx.request.post(API + '/api/auth/login', { data: { email: 'admin@demo.com', password: 'password123' } });
const body = await r.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
for (const seg of ['produce', 'schemes', 'verification']) {
  try { await page.goto(BASE + '/admin/' + seg, { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
  await new Promise((x) => setTimeout(x, 4000));
  const info = await page.evaluate(() => ({
    h1: document.querySelector('h1') ? document.querySelector('h1').innerText : null,
    nav: document.body.innerText.slice(0, 160).replace(/\n+/g, ' | '),
    rows: document.querySelectorAll('tbody tr').length,
    len: document.body.innerText.length,
  }));
  console.log('/admin/' + seg + ' :: h1=' + info.h1 + ' rows=' + info.rows + ' len=' + info.len);
  console.log('   ' + info.nav);
  await page.screenshot({ path: '_shots/fix_admin_' + seg + '.png' });
}
await browser.close();
