// UI click-through: open requirement -> build proposal -> accept & reserve,
// then verify the procurement order was created via the API.
import { launch, goto, diag, resetDiag, loginViaApi, close } from './_harness.mjs';

const API_BASE = 'http://localhost:3011';
const apiGet = async (path, token) => (await fetch(API_BASE + path, { headers: { Authorization: token } })).json();
const ordersOf = (resp) => resp?.data?.orders ?? resp?.data?.data ?? resp?.data ?? [];

const page = await launch({ viewport: { width: 1440, height: 1000 } });
const auth = await loginViaApi(page, 'buyer@demo.com');
const token = auth.token;

const before = ordersOf(await apiGet('/api/buyer/orders', token));
console.log('buyer orders before:', before.length);

resetDiag(page);
await goto(page, '/buyer/requirements', { wait: 3500 });

console.log('opening newest requirement (View matches)…');
await page.getByRole('button', { name: /View matches/i }).first().click();
await page.waitForTimeout(2500);

console.log('building proposal…');
await page.getByRole('button', { name: /Build procurement proposal/i }).click();
await page.waitForTimeout(2500);

console.log('accepting & reserving…');
await page.getByRole('button', { name: /Accept & Reserve/i }).first().click();
await page.waitForTimeout(4000);

const after = ordersOf(await apiGet('/api/buyer/orders', token));
console.log('buyer orders after:', after.length);
const created = after.find((o) => !before.some((b) => b.id === o.id));
console.log('new order:', created ? `${created.orderNumber} status=${created.status} total=${created.totalAmount}` : 'NOT FOUND');

const body = await page.evaluate(() => document.body.innerText);
console.log('page shows order code:', created ? body.includes(created.orderNumber) : false);

const d = diag(page);
const con = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
console.log('console errors:', con.length);
con.slice(0, 4).forEach((c) => console.log('   CON:', c.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((p) => console.log('   PAGEERR:', String(p).slice(0, 200)));

await close(page);
console.log(created ? '\nUI-ACCEPT: PASS' : '\nUI-ACCEPT: FAIL');
