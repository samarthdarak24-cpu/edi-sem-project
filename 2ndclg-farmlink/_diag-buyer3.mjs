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

const perr = [], cerr = [], bad = [], failed = [];
page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error') cerr.push(m.text().slice(0, 400)); });
page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) bad.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(API, '')); });
page.on('requestfailed', (r) => failed.push(r.method() + ' ' + r.url().replace(API, '') + ' :: ' + (r.failure() ? r.failure().errorText : '')));

const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'buyer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);

const routes = ['dashboard', 'marketplace', 'orders', 'suppliers', 'procurement', 'requirements', 'quality', 'payments', 'traceability', 'ai-insights', 'schemes', 'assistant', 'settings', 'blockchain'];
console.log('=== BUYER SWEEP (standalone) ===');
for (const seg of routes) {
  perr.length = 0; cerr.length = 0; bad.length = 0; failed.length = 0;
  let navErr = null;
  try {
    await page.goto(BASE + '/buyer/' + seg, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(2200);
  } catch (e) { navErr = String(e.message).slice(0, 120); }
  let h1 = null, len = 0;
  try {
    const st = await page.evaluate(() => ({ h1: document.querySelector('h1') ? document.querySelector('h1').innerText.slice(0, 42) : null, len: document.body.innerText.length }));
    h1 = st.h1; len = st.len;
  } catch (e) { navErr = (navErr || '') + ' EVALFAIL:' + String(e.message).slice(0, 60); }
  const flags = [];
  if (navErr) flags.push('NAV:' + navErr);
  if (perr.length) flags.push('PGERR(' + perr.length + ')');
  if (cerr.filter((x) => !/favicon|DevTools|WebSocket|HMR/i.test(x)).length) flags.push('CONSOLE(' + cerr.length + ')');
  if (bad.length) flags.push('HTTP(' + bad.length + ')');
  if (failed.length) flags.push('REQFAIL(' + failed.length + ')');
  console.log((flags.length ? 'x' : 'v') + ' /buyer/' + seg.padEnd(15) + ' len=' + String(len).padEnd(6) + ' h1=' + h1 + (flags.length ? '  ' + flags.join(' ') : ''));
  if (perr.length) perr.slice(0, 2).forEach((p) => console.log('     PGERR:', p));
  if (cerr.filter((x) => !/favicon|DevTools|WebSocket|HMR/i.test(x)).length) cerr.filter((x) => !/favicon|DevTools|WebSocket|HMR/i.test(x)).slice(0, 2).forEach((c) => console.log('     CONSOLE:', c));
  if (bad.length) bad.slice(0, 3).forEach((b) => console.log('     HTTP:', b));
  if (failed.length) failed.slice(0, 3).forEach((f) => console.log('     REQFAIL:', f));
}
await browser.close();
