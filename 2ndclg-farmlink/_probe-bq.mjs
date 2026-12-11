import { launch, loginViaApi, BASE } from './_harness.mjs';

(async () => {
  const page = await launch();
  await loginViaApi(page, 'buyer@demo.com', 'password123');
  await page.goto(`${BASE}/buyer/quality`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(5000);

  // Open the detail drawer if the page exposes a "View Details" control.
  const btn = page.locator('button:has-text("View Details")').first();
  if (await btn.count()) {
    await btn.click().catch(() => {});
    await page.waitForTimeout(2500);
  }

  const txt = await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    return (main.innerText || '').replace(/\n{2,}/g, '\n');
  });
  console.log('--- BUYER QUALITY FULL TEXT ---');
  console.log(txt);
  await page.__browser.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
