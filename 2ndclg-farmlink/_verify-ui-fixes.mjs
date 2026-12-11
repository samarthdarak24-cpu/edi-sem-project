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

const targets = [
  ['ai-insights', 'http://localhost:5173/farmer/ai-insights'],
  ['quality', 'http://localhost:5173/farmer/quality-verify'],
  ['mandi', 'http://localhost:5173/farmer/mandi'],
  ['payments', 'http://localhost:5173/farmer/payments'],
  ['ai-intelligence', 'http://localhost:5173/farmer/ai-intelligence'],
];

for (const [name, url] of targets) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 160)}`); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `reports/ui-${name}-fixed.png`, fullPage: true });
  const body = (await page.locator('body').innerText()).slice(0, 240).replace(/\n+/g, ' | ');
  console.log(`${name}: ${body} :: errors=${errors.length}`);
  page.removeAllListeners('pageerror');
}
await browser.close();
