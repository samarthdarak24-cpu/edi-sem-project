const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3011/api';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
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
    localStorage.setItem('kisanexus_mode_v', '2');
  }, { token, user });

  await page.goto(`${BASE}/marketplace`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  const labels = await page.locator('button').allInnerTexts();
  console.log('BUTTON LABELS:', JSON.stringify(labels.filter(Boolean).map(s => s.replace(/\s+/g, ' ').trim()).slice(0, 40)));
  const ls = await page.evaluate(() => ({
    user: localStorage.getItem('kisanexus_user'),
    token: !!localStorage.getItem('kisanexus_token'),
    mode: localStorage.getItem('kisanexus_mode'),
  }));
  console.log('LS:', JSON.stringify(ls).slice(0, 300));
  const body = await page.locator('body').innerText();
  console.log('has Sign in to Buy:', /sign in to buy/i.test(body));
  console.log('has Buy Now:', /buy now/i.test(body));
  console.log('listing count guess:', (body.match(/\/\s*Qtl/gi) || []).length);
  await page.screenshot({ path: 'marketplace-auth.png', fullPage: true });
  await browser.close();
})();
