const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3011/api';
const ORDER_NUMS = ['KNX-101752', 'KNX-101820']; // onion, tomato

const CASES = [
  { role: 'buyer', email: 'buyer@demo.com', path: '/buyer/orders' },
  { role: 'fpo', email: 'fpo@demo.com', path: '/fpo/orders' },
  { role: 'farmer', email: 'farmer1@example.com', path: '/farmer/orders' },
];

(async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  for (const c of CASES) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e.message)));
    const lr = await page.request.post(`${API}/auth/login`, { data: { email: c.email, password: 'password123' } });
    const lj = await lr.json();
    const token = lj.token || lj.data?.token;
    const user = lj.user || lj.data?.user || {};
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('kisanexus_token', token);
      localStorage.setItem('kn_token', token);
      localStorage.setItem('kisanexus_user', JSON.stringify(user));
      localStorage.setItem('kn_user', JSON.stringify(user));
    }, { token, user });
    await page.goto(`${BASE}${c.path}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4500);
    const bodyText = await page.locator('body').innerText().catch(() => '');
    const found = ORDER_NUMS.filter((n) => bodyText.includes(n));
    const empty = /No orders found\.|No orders\./.test(bodyText);
    const rows = await page.locator('[class*="rounded-2xl"]').count();
    await page.screenshot({ path: `orders-${c.role}.png`, fullPage: true });
    results.push({ role: c.role, path: c.path, ordersFound: found, showsEmpty: empty, rowishEls: rows, errors: errs });
    await page.close();
  }
  await browser.close();
  console.log(JSON.stringify(results, null, 2));
})();
