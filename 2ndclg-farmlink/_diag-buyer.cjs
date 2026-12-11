const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3011/api';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message)));
  page.on('dialog', async (d) => { console.log('DIALOG:', d.message()); await d.accept(); });
  page.on('response', async (r) => {
    if (r.url().includes('/api/marketplace/listings')) {
      console.log('LISTINGS API', r.status(), (await r.text().catch(() => '')).slice(0, 200));
    }
  });

  const lr = await page.request.post(`${API}/auth/login`, { data: { email: 'buyer@demo.com', password: 'password123' } });
  const lj = await lr.json();
  const token = lj.token || lj.data?.token;
  const user = lj.user || lj.data?.user || {};
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('kisanexus_token', token);
    localStorage.setItem('kn_token', token);
    localStorage.setItem('kisanexus_user', JSON.stringify(user));
    localStorage.setItem('kn_user', JSON.stringify(user));
    localStorage.setItem('kisanexus_mode', 'live');
  }, { token, user });

  for (const path of ['/buyer/marketplace', '/buyer/dashboard', '/buyer/orders']) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    const body = await page.locator('body').innerText().catch(() => '');
    const buy = await page.getByRole('button', { name: /buy now|order/i }).count();
    console.log(`\n=== ${path} ===`);
    console.log('buy/order buttons:', buy);
    console.log('has "Sign In":', /\bSign In\b/.test(body));
    console.log('text head:', body.replace(/\s+/g, ' ').slice(0, 300));
    await page.screenshot({ path: `diag${path.replace(/\//g, '_')}.png`, fullPage: false });
  }
  console.log('\nPAGE ERRORS:', errs);
  await browser.close();
})();
