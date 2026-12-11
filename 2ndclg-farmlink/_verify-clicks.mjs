import { chromium } from 'playwright';

const login = await fetch('http://localhost:3011/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'farmer@demo.com', password: 'password123' }),
}).then((r) => r.json());

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.addInitScript(({ token, user }) => {
  localStorage.setItem('kn_token', token);
  localStorage.setItem('kisanexus_token', token);
  localStorage.setItem('kisanexus_user', JSON.stringify(user));
}, { token: login.token, user: login.user });

await page.goto('http://localhost:5173/farmer/quality-verify', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.getByText('Results', { exact: true }).first().click();
await page.waitForTimeout(1200);
await page.screenshot({ path: 'reports/ui-quality-results-fixed.png', fullPage: true });
console.log('quality results text:', (await page.locator('body').innerText()).includes('Grade'));

await page.goto('http://localhost:5173/farmer/payments', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const view = page.getByText('View Details', { exact: true }).first();
console.log('view details buttons:', await view.count());
if (await view.count()) {
  await view.click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'reports/ui-payment-detail-fixed.png', fullPage: true });
  const txt = await page.locator('body').innerText();
  console.log('detail visible:', txt.includes('Payment Details'), txt.includes('Transaction ID'));
}
await browser.close();
