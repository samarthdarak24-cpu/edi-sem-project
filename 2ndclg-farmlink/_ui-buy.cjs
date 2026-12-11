const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3011/api';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message)));
  page.on('dialog', async (d) => { console.log('DIALOG:', d.message()); await d.accept(); });

  const lr = await page.request.post(`${API}/auth/login`, { data: { email: 'buyer@demo.com', password: 'password123' } });
  const lj = await lr.json();
  const token = lj.token || lj.data?.token;
  const user = lj.user || lj.data?.user || {};
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('kisanexus_token', token);
    localStorage.setItem('kn_token', token);
    localStorage.setItem('kisanexus_user', JSON.stringify(user));
    localStorage.setItem('kn_user', JSON.stringify(user));
  }, { token, user });

  await page.goto(`${BASE}/marketplace`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);

  const buyButtons = page.getByRole('button', { name: /buy now/i });
  const count = await buyButtons.count();
  console.log('BUY BUTTONS:', count);

  // Capture a listing name near the first buy button for reference.
  const cardText = await buyButtons.first().locator('xpath=ancestor::*[contains(@class,"rounded")][1]').innerText().catch(() => '');
  console.log('FIRST CARD:', cardText.replace(/\n/g, ' | ').slice(0, 160));

  if (count) {
    await buyButtons.first().click();
    await page.waitForTimeout(800);
    const qty = page.locator('input[type="number"]').first();
    await qty.fill('5');
    const place = page.getByRole('button', { name: /^place order$/i });
    console.log('PLACE BTN:', await place.count());
    await place.click();
    await page.waitForTimeout(2500);
  }

  const body = await page.locator('body').innerText().catch(() => '');
  console.log('ERROR TEXT PRESENT:', /failed to place order|invalid quantity|backend unavailable/i.test(body));
  console.log('PAGE ERRORS:', errs);
  await page.screenshot({ path: 'marketplace-buy.png', fullPage: false });
  await browser.close();
})();
