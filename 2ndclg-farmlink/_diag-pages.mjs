import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const ROLES = {
  'farmer@demo.com': ['payments', 'traceability', 'orders', 'logistics'],
  'fpo@demo.com': ['orders', 'produce', 'stock-hub', 'farmers'],
  'buyer@demo.com': ['traceability', 'orders', 'suppliers', 'payments'],
  'admin@demo.com': ['produce', 'verification', 'reports', 'schemes', 'orders', 'users'],
};
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
for (const [email, segs] of Object.entries(ROLES)) {
  const role = email.split('@')[0];
  const r = await ctx.request.post(API + '/api/auth/login', { data: { email, password: 'password123' } });
  const body = await r.json();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.evaluate((d) => {
    localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
  }, body);
  console.log('\n=== ' + role.toUpperCase() + ' ===');
  for (const seg of segs) {
    try { await page.goto(BASE + '/' + role + '/' + seg, { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
    await new Promise((x) => setTimeout(x, 3500));
    const info = await page.evaluate(() => {
      const d = window.__knDb || {};
      const t = document.body.innerText.replace(/\n+/g, ' | ');
      return { h1: document.querySelector('h1') ? document.querySelector('h1').innerText : null, text: t.slice(0, 220), len: t.length };
    }).catch((e) => ({ err: String(e).slice(0, 80) }));
    console.log('  /' + role + '/' + seg + ' :: h1=' + info.h1 + ' len=' + info.len);
    console.log('     ' + info.text);
  }
}
await browser.close();
