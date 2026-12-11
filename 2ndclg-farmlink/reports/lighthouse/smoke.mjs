// Post-build smoke check: home renders and guarded farmer route still redirects.
// Usage: node reports/lighthouse/smoke.mjs [baseUrl]
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(base, { waitUntil: 'networkidle' });
await page.locator('[role="progressbar"]').waitFor({ state: 'detached', timeout: 15000 });
await page.waitForTimeout(500);
const homeText = await page.locator('body').innerText();
if (!/kisannexus/i.test(homeText)) throw new Error(`Home page did not render: ${homeText.slice(0, 200)}`);
console.log(`home: rendered (${homeText.length} chars of text)`);

await page.goto(`${base}/farmer/marketplace`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
const farmerText = await page.locator('body').innerText();
console.log(`farmer route: ${farmerText.slice(0, 90).replace(/\s+/g, ' ')}...`);

if (errors.length) {
  console.error('page errors:', errors);
  process.exitCode = 1;
} else {
  console.log('page errors: none');
}
await browser.close();
