// Live check of the FPO screens after the mock-UI sweep.
// Authenticates through the API, seeds the session the app expects, then prints
// what each FPO screen actually renders (plus console errors).
const BASE = 'http://localhost:5173';
const API = 'http://localhost:3011';

const PAGES = [
  ['dashboard', '/fpo'],
  ['farmers', '/fpo/farmers'],
  ['inventory', '/fpo/inventory'],
  ['payments', '/fpo/payments'],
  ['orders', '/fpo/orders'],
  ['quality', '/fpo/quality'],
  ['marketplace', '/fpo/marketplace'],
];

const login = await fetch(`${API}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'fpo@demo.com', password: 'password123' }),
}).then((r) => r.json());

const token = login.token ?? login.data?.token;
const user = login.user ?? login.data?.user;
if (!token || !user) {
  console.log('LOGIN FAILED', JSON.stringify(login).slice(0, 400));
  process.exit(1);
}
console.log('logged in as', user.email, user.role, '| token', String(token).slice(0, 12) + '…');

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

// Seed the session before any app script runs.
await ctx.addInitScript(([t, u]) => {
  localStorage.setItem('kn_token', t);
  localStorage.setItem('kisanexus_token', t);
  localStorage.setItem('kn_user', JSON.stringify(u));
  localStorage.setItem('kisanexus_user', JSON.stringify(u));
}, [token, user]);

const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 180)); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).slice(0, 180)));

for (const [name, path] of PAGES) {
  errors.length = 0;
  try {
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(4500);
    const text = (await page.locator('body').innerText()).replace(/\s*\n\s*/g, ' | ').replace(/(\|\s*){2,}/g, '| ');
    console.log(`\n=== ${name} (${path}) ===`);
    console.log(text.slice(0, 1500));
    if (errors.length) console.log('!! errors:', [...new Set(errors)].slice(0, 4).join(' ;; '));
  } catch (e) {
    console.log(`\n=== ${name} (${path}) FAILED: ${String(e).slice(0, 180)}`);
  }
}

await browser.close();
