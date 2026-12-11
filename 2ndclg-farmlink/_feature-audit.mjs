// Feature + image audit for every role dashboard.
//
// Drives real Chrome (playwright-core, no browser download) against the dev
// server, logs in as each demo role, walks EVERY sidebar feature route and
// reports, per route:
//   - rendered heading + body length (is the screen actually populated?)
//   - table rows / cards / buttons / images (does the feature have content?)
//   - broken <img> elements (naturalWidth === 0) with the offending src
//   - non-2xx /api responses and console errors
//
// Usage:  node _feature-audit.mjs            (web on :5173, api on :3011)
//         node _feature-audit.mjs --json out.json
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
];
const executablePath = CHROME_PATHS.find((p) => p && fs.existsSync(p));
if (!executablePath) {
  console.error('Chrome not found — cannot run the browser audit.');
  process.exit(2);
}

// Mirrors src/components/dashboard/DashboardLayout.tsx navigation.
const ROUTES = {
  FARMER: [
    '/farmer/dashboard', '/farmer/produce', '/farmer/orders', '/farmer/logistics',
    '/farmer/ai-intelligence', '/farmer/payments', '/farmer/price',
    '/farmer/quality-verify', '/farmer/quality', '/farmer/traceability',
    '/farmer/schemes', '/farmer/farm', '/farmer/marketplace', '/farmer/ai-insights',
    '/farmer/demand', '/farmer/assistant', '/farmer/blockchain',
  ],
  FPO: [
    '/fpo/dashboard', '/fpo/marketplace', '/fpo/farmers', '/fpo/produce',
    '/fpo/inventory', '/fpo/orders', '/fpo/quality', '/fpo/payments',
    '/fpo/logistics', '/fpo/ai-insights', '/fpo/blockchain', '/fpo/stock-hub',
    '/fpo/procurement', '/fpo/settlements', '/fpo/schemes', '/fpo/assistant',
    '/fpo/analytics',
  ],
  BUYER: [
    '/buyer/dashboard', '/buyer/marketplace', '/buyer/requirements', '/buyer/orders',
    '/buyer/quality', '/buyer/payments', '/buyer/suppliers', '/buyer/procurement',
    '/buyer/traceability', '/buyer/ai-insights', '/buyer/blockchain', '/buyer/schemes',
    '/buyer/assistant', '/buyer/matches',
  ],
  ADMIN: [
    '/admin/dashboard', '/admin/users', '/admin/farmers', '/admin/buyers', '/admin/fpos',
    '/admin/produce', '/admin/orders', '/admin/payments', '/admin/settlements',
    '/admin/verification', '/admin/quality', '/admin/traceability', '/admin/audit',
    '/admin/reports', '/admin/schemes', '/admin/analytics', '/admin/mandi',
    '/admin/blockchain', '/admin/settings',
  ],
};

const EMAIL = {
  FARMER: 'farmer@demo.com', FPO: 'fpo@demo.com',
  BUYER: 'buyer@demo.com', ADMIN: 'admin@demo.com',
};

// Text that means a screen fell back to a placeholder instead of real data.
const SUSPECT = ['Not your section', 'Coming soon', 'Nothing here', 'Backend and mock fallback unavailable'];

const browser = await chromium.launch({
  headless: true, executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

let apiErrors = [];
let consoleErrors = [];
page.on('response', (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) apiErrors.push(`${r.status()} ${r.url().replace(BASE, '')}`);
});
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e?.message ?? e).split('\n')[0]}`));

async function login(email) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill(email);
  await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(3500);
}

const report = [];

for (const [role, routes] of Object.entries(ROUTES)) {
  console.log(`\n########## ${role} ##########`);
  apiErrors = [];
  consoleErrors = [];
  await login(EMAIL[role]);

  for (const route of routes) {
    apiErrors = [];
    consoleErrors = [];
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2200);
    // Bring every image into view before judging it: the app scrolls inside
    // nested containers, so window-level scrolling leaves loading="lazy" images
    // untouched and they get misreported as broken.
    const imgCount = await page.locator('img').count();
    for (let i = 0; i < imgCount; i += 1) {
      await page.locator('img').nth(i).scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    }
    await page.waitForFunction(
      () => [...document.images].every((i) => i.complete),
      null, { timeout: 10000 },
    ).catch(() => {});

    const info = await page.evaluate((suspect) => {
      const imgs = [...document.querySelectorAll('img')];
      const text = (document.body.innerText || '').replace(/\s+/g, ' ');
      return {
        url: location.pathname,
        h1: (document.querySelector('h1')?.innerText ?? '').trim(),
        bodyLen: text.length,
        rows: document.querySelectorAll('table tbody tr').length,
        cards: document.querySelectorAll('[data-testid], article, li').length,
        buttons: [...document.querySelectorAll('button')].filter((b) => b.offsetParent !== null).length,
        images: imgs.length,
        broken: imgs.filter((i) => !(i.complete && i.naturalWidth > 0))
          .map((i) => (i.currentSrc || i.src || '(no src)').slice(-70)),
        suspect: suspect.filter((s) => text.includes(s)),
        loading: /Loading\.\.\./.test(text),
      };
    }, SUSPECT);

    const realApi = [...new Set(apiErrors)].filter((e) => !(e.startsWith('401') && e.includes('/auth/me')));
    const entry = {
      role, route,
      ...info,
      apiErrors: realApi,
      consoleErrors: [...new Set(consoleErrors)].slice(0, 3),
    };
    report.push(entry);

    const bad = info.broken.length || realApi.length || info.suspect.length || info.loading || info.bodyLen < 400;
    const tag = bad ? 'WARN ' : 'ok   ';
    console.log(`  ${tag} ${route.padEnd(24)} body=${String(info.bodyLen).padStart(5)} rows=${String(info.rows).padStart(3)} btn=${String(info.buttons).padStart(3)} img=${String(info.images).padStart(3)} broken=${info.broken.length}`);
    if (info.broken.length) console.log(`         broken: ${[...new Set(info.broken)].slice(0, 3).join(' | ')}`);
    if (realApi.length) console.log(`         api: ${realApi.slice(0, 3).join(' | ')}`);
    if (info.suspect.length) console.log(`         suspect: ${info.suspect.join(', ')}`);
  }
}

await browser.close();

const brokenTotal = report.reduce((n, r) => n + r.broken.length, 0);
const apiTotal = report.reduce((n, r) => n + r.apiErrors.length, 0);
const suspectTotal = report.reduce((n, r) => n + r.suspect.length, 0);
console.log(`\n==== routes=${report.length} brokenImages=${brokenTotal} apiErrors=${apiTotal} suspect=${suspectTotal} ====`);

const jsonFlag = process.argv.indexOf('--json');
if (jsonFlag > -1 && process.argv[jsonFlag + 1]) {
  fs.writeFileSync(process.argv[jsonFlag + 1], JSON.stringify(report, null, 2));
  console.log(`report written to ${process.argv[jsonFlag + 1]}`);
}

process.exit(brokenTotal || apiTotal || suspectTotal ? 1 : 0);