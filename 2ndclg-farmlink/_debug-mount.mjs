// Debug why the SPA is not mounting.
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { chromium } = req('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('CONSOLE[' + m.type() + ']:', m.text().slice(0, 400)));
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e.stack || e.message).slice(0, 600)));
page.on('requestfailed', (r) => console.log('REQFAIL:', r.url(), r.failure()?.errorText));
page.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });

await page.goto('http://localhost:5173/farmer/dashboard', { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForTimeout(9000);
const len = await page.evaluate(() => document.getElementById('root')?.innerHTML.length ?? -1);
console.log('root innerHTML length:', len);
console.log('body text sample:', (await page.evaluate(() => document.body.innerText)).slice(0, 200));
await browser.close();
