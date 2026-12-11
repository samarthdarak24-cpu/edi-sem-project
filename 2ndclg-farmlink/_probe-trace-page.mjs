import { launch, loginViaApi, BASE } from './_harness.mjs';

(async () => {
  const page = await launch();
  await loginViaApi(page, 'farmer@demo.com', 'password123');
  await page.goto(`${BASE}/farmer/traceability`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(4500);

  const full = await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    return (main.innerText || '').replace(/\n+/g, '\n');
  });
  console.log('--- MAIN TEXT ---');
  console.log(full);

  // Ask the app directly what the endpoint returns through its own client.
  const viaClient = await page.evaluate(async () => {
    const r = await fetch('/api/traceability', {
      headers: { Authorization: `Bearer ${localStorage.getItem('kisanexus_token')}` },
    });
    const j = await r.json();
    return { status: r.status, success: j.success, isArray: Array.isArray(j.data), n: Array.isArray(j.data) ? j.data.length : -1 };
  });
  console.log('\n--- via fetch from page ---');
  console.log(JSON.stringify(viaClient));

  await page.__browser.close();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
