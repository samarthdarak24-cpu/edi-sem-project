import { chromium } from 'playwright';

async function session(email) {
  return fetch('http://localhost:3011/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  }).then((r) => r.json());
}
const browser = await chromium.launch({ headless: true });

async function open(url, login) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('kn_token', token);
    localStorage.setItem('kisanexus_token', token);
    localStorage.setItem('kisanexus_user', JSON.stringify(user));
  }, { token: login.token, user: login.user });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  return page;
}

const farmer = await session('farmer@demo.com');
const p1 = await open('http://localhost:5173/farmer/produce', farmer);
await p1.getByText('Add Produce', { exact: true }).first().click();
await p1.waitForTimeout(1800);
await p1.screenshot({ path: 'reports/ui-fair-price-live.png', fullPage: true });
console.log('fair price card:', (await p1.locator('body').innerText()).includes('Live mandi data'));
await p1.close();

const admin = await session('admin@demo.com');
const p2 = await open('http://localhost:5173/admin/mandi', admin);
await p2.screenshot({ path: 'reports/ui-live-mandi-fixed.png', fullPage: true });
console.log('mandi page:', (await p2.locator('body').innerText()).includes('Trending Up'));
await p2.close();
await browser.close();
