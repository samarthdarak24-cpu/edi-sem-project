import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const ROLE_PAGES = {
  'buyer@demo.com': ['marketplace', 'orders', 'suppliers'],
  'fpo@demo.com': ['produce', 'farmers', 'stock-hub', 'orders'],
};
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
for (const [email, segs] of Object.entries(ROLE_PAGES)) {
  const role = email.split('@')[0];
  const r = await ctx.request.post(API + '/api/auth/login', { data: { email, password: 'password123' } });
  const b = await r.json();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.evaluate((d) => {
    localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
  }, b);
  console.log('\n=== ' + role.toUpperCase() + ' ===');
  for (const seg of segs) {
    try { await page.goto(BASE + '/' + role + '/' + seg, { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
    await new Promise((x) => setTimeout(x, 4000));
    const info = await page.evaluate(() => {
      const t = document.body.innerText;
      const after = t.split(/Government Schemes|Settings|Blockchain/i)[0];
      return { h1: document.querySelector('h1')?.innerText ?? null, rows: document.querySelectorAll('tbody tr').length, cards: document.querySelectorAll('[data-testid*="listing"], [class*="rounded-2xl"]').length, len: t.length, sample: t.slice(300, 620).replace(/\n+/g, ' | ') };
    });
    console.log('/' + role + '/' + seg + ' :: h1=' + info.h1 + ' rows=' + info.rows + ' cards=' + info.cards + ' len=' + info.len);
    console.log('   CONTENT: ' + info.sample);
  }
}
await browser.close();
