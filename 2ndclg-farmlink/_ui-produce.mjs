// UI click-through of the farmer "Add Produce" flow.
import { launch, goto, diag, resetDiag, loginViaApi, close } from './_harness.mjs';

const API_BASE = 'http://localhost:3011';
const apiGet = async (path, token) => (await fetch(API_BASE + path, { headers: { Authorization: token } })).json();
const listOf = (resp) => resp?.data?.produce ?? resp?.data?.listings ?? resp?.data?.data ?? resp?.data ?? [];

const page = await launch({ viewport: { width: 1440, height: 1000 } });
const auth = await loginViaApi(page, 'farmer@demo.com');
const token = auth.token;

const before = listOf(await apiGet('/api/farmer/produce', token));
console.log('farmer produce before:', before.length);

resetDiag(page);
await goto(page, '/farmer/produce', { wait: 3500 });

console.log('opening Add Produce…');
await page.getByRole('button', { name: /Add Produce/i }).first().click();
await page.waitForTimeout(700);

await page.getByPlaceholder('e.g. Nashik').fill('UITestFarm');
await page.getByPlaceholder('2500').fill('4321');
await page.getByPlaceholder('2800').fill('2900');
await page.waitForTimeout(200);

console.log('publishing produce…');
await page.getByRole('button', { name: /Publish Produce/i }).click();
await page.waitForTimeout(4500);

const after = listOf(await apiGet('/api/farmer/produce', token));
console.log('farmer produce after:', after.length);
const created = after.find((p) => String(p.location || '').includes('UITestFarm'));
console.log('new listing:', created ? `${created.cropName} qty=${created.quantity} ${created.unit} @${created.expectedPrice} status=${created.status}` : 'NOT FOUND');

const body = await page.evaluate(() => document.body.innerText);
console.log('page shows UITestFarm:', /UITestFarm/.test(body));

const d = diag(page);
const con = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
console.log('console errors:', con.length);
con.slice(0, 4).forEach((c) => console.log('   CON:', c.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((p) => console.log('   PAGEERR:', String(p).slice(0, 200)));

await close(page);
console.log(created ? '\nUI-PRODUCE: PASS' : '\nUI-PRODUCE: FAIL');
