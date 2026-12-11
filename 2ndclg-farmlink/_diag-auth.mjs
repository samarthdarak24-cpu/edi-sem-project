// Diagnose why /api/auth/me returns 403 from the browser session.
import { launch, goto, loginViaApi, close, diag, API } from './_harness.mjs';

const page = await launch();
await loginViaApi(page, 'farmer@demo.com');
await page.waitForTimeout(500);

const ls = await page.evaluate(() => ({
  kn_token: localStorage.getItem('kn_token'),
  kisanexus_token: localStorage.getItem('kisanexus_token'),
  kisanexus_user: localStorage.getItem('kisanexus_user'),
}));
console.log('localStorage:', JSON.stringify(ls).slice(0, 400));

// Intercept and print the auth header actually sent
page.on('request', (r) => {
  if (r.url().includes('/api/')) {
    console.log('REQ', r.method(), r.url().replace(API, ''), '| auth=', (r.headers()['authorization'] || 'NONE').slice(0, 30));
  }
});
page.on('response', async (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) {
    let body = '';
    try { body = (await r.text()).slice(0, 200); } catch {}
    console.log('RESP', r.status(), r.url().replace(API, ''), body);
  }
});

await goto(page, '/farmer/settings', { wait: 3000 });
console.log('diag:', JSON.stringify(diag(page), null, 2).slice(0, 1500));
await close(page);
