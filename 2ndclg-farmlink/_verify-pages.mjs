// Focused browser check on the pages previously reported as thin/broken.
import { launch, loginViaApi, diag, API } from './_harness.mjs';

const BASE = 'http://localhost:5173';

async function check(page, path, label) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(5000);
  const info = await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const t = (main.innerText || '').replace(/\s+/g, ' ').trim();
    return {
      len: t.length,
      text: t.slice(0, 400),
      hasUndefined: /\bundefined\b/.test(t),
      hasNaN: /\bNaN\b/.test(t),
      imgs: [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).length,
    };
  });
  const d = diag(page);
  console.log(`\n=== ${label} (${path}) ===`);
  console.log(`  len=${info.len} undefined=${info.hasUndefined} NaN=${info.hasNaN} brokenImgs=${info.imgs}`);
  console.log(`  consoleErrs=${d.consoleErrors.length} bad=${d.badResponses.length}`);
  if (d.badResponses.length) console.log(`  BAD: ${d.badResponses.slice(0, 4).join(' | ')}`);
  if (d.consoleErrors.length) console.log(`  ERR: ${d.consoleErrors.slice(0, 3).join(' | ').slice(0, 300)}`);
  // Strip the shared sidebar/header chrome so the length reflects the page's
  // own content rather than navigation that appears on every screen.
  const own = info.text.replace(/^.*?View profile\s*/s, '');
  console.log(`  content: ${own.slice(0, 520)}`);
  return info;
}

(async () => {
  // ---- FARMER ----
  let page = await launch();
  await loginViaApi(page, 'farmer@demo.com', 'password123');
  await check(page, '/farmer/traceability', 'FARMER traceability');
  await check(page, '/farmer/quality', 'FARMER quality');
  await page.__browser.close();

  // ---- BUYER ----
  page = await launch();
  await loginViaApi(page, 'buyer@demo.com', 'password123');
  await check(page, '/buyer/quality', 'BUYER quality');
  await check(page, '/buyer/traceability', 'BUYER traceability');
  await check(page, '/buyer/matches', 'BUYER matches');
  await page.__browser.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
