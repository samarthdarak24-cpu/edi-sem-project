const { chromium } = require('@playwright/test');
const API = 'http://127.0.0.1:3011/api';
const BASE = 'http://127.0.0.1:5173';

async function pageAs(browser, email) {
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

(async () => {
  const browser = await chromium.launch({ headless: true });

  // 1. Farmer sees FPO-aggregated orders for produce they supplied.
  {
    const { page } = await pageAs(browser, 'farmer@demo.com');
    await page.goto(`${BASE}/farmer/orders`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
    const body = await page.locator('body').innerText();
    const nums = Array.from(new Set(body.match(/KNX-\d+/g) || []));
    console.log('FARMER SEES:', nums.slice(0, 10));
    console.log('FARMER has 696649:', nums.includes('KNX-696649'), '| has 687970:', nums.includes('KNX-687970'));
    await page.close();
  }

  // 2. Buyer marketplace total = qty * price (not qty/100 * price).
  {
    const { page } = await pageAs(browser, 'buyer@demo.com');
    await page.goto(`${BASE}/buyer/marketplace`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(4000);
    const buy = page.getByRole('button', { name: /buy now/i });
    if (await buy.count()) {
      await buy.first().click();
      await page.waitForTimeout(600);
      const qty = page.locator('input[type="number"]').first();
      await qty.fill('10');
      await page.waitForTimeout(300);
      const modalText = await page.locator('body').innerText();
      const totalLine = (modalText.match(/Total Value\s*₹[\d,]+/) || [''])[0];
      const priceLine = (modalText.match(/₹[\d,]+\s*\/\s*(kg|qtl|tonne|Qtl)/i) || [''])[0];
      console.log('MODAL total:', totalLine, '| price/unit:', priceLine);
      await page.screenshot({ path: 'buyer-order-modal.png', fullPage: false });
    } else {
      console.log('no buy buttons found');
    }
    await page.close();
  }

  await browser.close();
})();
