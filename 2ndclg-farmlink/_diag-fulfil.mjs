// Diagnose the fulfilment UI: what orders/buttons does FPO logistics show,
// and what actions does the buyer order detail offer for a procurement order?
import { launch, goto, pageHealth, loginViaApi, close, API } from './_harness.mjs';

const j = async (path, token) => {
  const r = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const unwrap = (b) => b?.data ?? b;

const page = await launch({ viewport: { width: 1440, height: 900 } });

// --- FPO logistics ---
const fpo = await loginViaApi(page, 'fpo@demo.com');
await page.waitForTimeout(800);
await goto(page, '/fpo/logistics', { wait: 3500 });
const fpoOrders = unwrap((await j('/api/fpo/orders', fpo.token)).body);
const fpoList = Array.isArray(fpoOrders) ? fpoOrders : (fpoOrders?.orders ?? []);
console.log('FPO orders (API):', fpoList.length);
fpoList.slice(0, 10).forEach((o) => console.log('   ', o.orderNumber, '| status', o.status));
const fpoBody = await page.evaluate(() => document.body.innerText.slice(0, 500));
console.log('--- /fpo/logistics body (first 500) ---\n' + fpoBody);
const markShipped = await page.getByRole('button', { name: /Mark Shipped/i }).count();
const markDelivered = await page.getByRole('button', { name: /Mark Delivered/i }).count();
console.log('Mark Shipped buttons:', markShipped, '| Mark Delivered buttons:', markDelivered);

// --- buyer order detail for the most recent procurement order ---
const buyer = await loginViaApi(page, 'buyer@demo.com');
await page.waitForTimeout(800);
const bo = unwrap((await j('/api/buyer/orders', buyer.token)).body);
const boList = Array.isArray(bo) ? bo : (bo?.orders ?? []);
const proc = boList.filter((o) => String(o.orderNumber || '').includes('PROC')).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
console.log('\nnewest procurement order:', proc?.orderNumber, '| status', proc?.status, '| id', proc?.id);
if (proc) {
  await goto(page, `/buyer/orders/${proc.id}`, { wait: 3500 });
  const h = await pageHealth(page);
  const body = await page.evaluate(() => document.body.innerText.slice(0, 500));
  console.log('--- /buyer/orders/:id body (first 500) ---\n' + body);
  const pay = await page.getByRole('button', { name: /Pay Now|Pay/i }).count();
  const confirm = await page.getByRole('button', { name: /Confirm Delivery|Confirm Receipt/i }).count();
  console.log('Pay buttons:', pay, '| Confirm Delivery buttons:', confirm);
}

await close(page);
console.log('\nDONE');
