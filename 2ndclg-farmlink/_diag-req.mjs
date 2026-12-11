// Find which code path still requests /api/buyer/requirements as a farmer.
import { launch, goto, loginViaApi, close, API } from './_harness.mjs';

const page = await launch();
await loginViaApi(page, 'farmer@demo.com');

page.on('request', (r) => {
  if (r.url().includes('requirements')) {
    console.log('REQ', r.method(), r.url().replace(API, ''), '| auth=', (r.headers()['authorization'] || 'NONE').slice(0, 24));
  }
});
page.on('response', async (r) => {
  if (r.url().includes('requirements')) {
    console.log('RESP', r.status(), r.url().replace(API, ''));
  }
});

await goto(page, '/farmer/orders', { wait: 4500 });

const who = await page.evaluate(() => ({
  user: localStorage.getItem('kisanexus_user'),
  token: (localStorage.getItem('kisanexus_token') || '').slice(0, 24),
}));
console.log('session:', JSON.stringify(who).slice(0, 220));
await close(page);
