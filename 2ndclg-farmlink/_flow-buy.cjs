const { chromium } = require('@playwright/test');
const BASE = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:3011/api';

async function authPage(browser, email) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const lr = await page.request.post(`${API}/auth/login`, { data: { email, password: 'password123' } });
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
  return { page, token };
}

async function buyCrop(browser, crop) {
  const { page, token } = await authPage(browser, 'buyer@demo.com');
  await page.goto(`${BASE}/buyer/marketplace`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);

  // Card containing the crop name, then its Buy Now button.
  const card = page.locator('div').filter({ hasText: new RegExp(`\\b${crop}\\b`, 'i') });
  const buy = page.getByRole('button', { name: /buy now/i });
  const n = await buy.count();
  // Find the buy button whose ancestor card mentions the crop.
  let clicked = false;
  for (let i = 0; i < n; i++) {
    const b = buy.nth(i);
    const txt = await b.locator('xpath=ancestor::div[3]').innerText().catch(() => '');
    if (new RegExp(`\\b${crop}\\b`, 'i').test(txt)) { await b.click(); clicked = true; break; }
  }
  if (!clicked) { await page.close(); return { crop, error: `no buy button for ${crop} (buttons=${n})` }; }

  await page.waitForTimeout(700);
  const qty = page.locator('input[type="number"]').first();
  await qty.fill('50');
  const loc = page.locator('input[placeholder*="Mumbai"]').first();
  if (await loc.count()) await loc.fill('Pune, Maharashtra');
  await page.getByRole('button', { name: /confirm order/i }).click();
  await page.waitForTimeout(2500);
  const body = await page.locator('body').innerText();
  const success = (body.match(/Order placed! Order ID: \S+/) || [''])[0];
  const err = (body.match(/Could not place the order\.|Please enter a delivery location\./) || [''])[0];
  await page.close();
  return { crop, clicked, success, err };
}

async function orderNumbersFor(browser, email, path) {
  const { page } = await authPage(browser, email);
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  const body = await page.locator('body').innerText();
  const nums = Array.from(new Set(body.match(/KNX-\d+/g) || []));
  await page.close();
  return nums;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const onion = await buyCrop(browser, 'Onion');
  const tomato = await buyCrop(browser, 'Tomato');
  console.log('BUY RESULTS', JSON.stringify({ onion, tomato }, null, 2));

  const buyerNums = await orderNumbersFor(browser, 'buyer@demo.com', '/buyer/orders');
  const fpoNums = await orderNumbersFor(browser, 'fpo@demo.com', '/fpo/orders');
  console.log('BUYER ORDER NUMS (first 8):', buyerNums.slice(0, 8));
  console.log('FPO ORDER NUMS (first 8):', fpoNums.slice(0, 8));
  await browser.close();
})();
