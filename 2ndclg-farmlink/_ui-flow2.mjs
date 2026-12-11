// Full UI click-through of the hero buyer procurement journey:
//   create RFQ -> view matches -> build proposal -> Accept & Reserve -> Pay Now.
// Every step is driven by real clicks; persistence is verified via the API.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, shot, close, API } from './_harness.mjs';

const j = async (path, token) => {
  const r = await fetch(`${API}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const unwrap = (b) => b?.data ?? b;

const page = await launch({ viewport: { width: 1440, height: 900 } });
const auth = await loginViaApi(page, 'buyer@demo.com');
const token = auth.token;
await page.waitForTimeout(800);

let step = 0;
const log = (m) => console.log(`\n[${++step}] ${m}`);

// ---------- 1. create the requirement via the UI ----------------------------
log('create requirement via UI');
await goto(page, '/buyer/requirements', { wait: 3000 });
await page.getByRole('button', { name: /New Requirement/i }).first().click();
await page.waitForSelector('h2:has-text("New Procurement Requirement")', { timeout: 10000 });
await page.getByLabel('Crop', { exact: false }).selectOption('Tomato');
await page.getByLabel('Quantity', { exact: false }).fill('10000');
await page.getByLabel('Budget from', { exact: false }).fill('32');
await page.getByLabel('Budget to', { exact: false }).fill('38');
await page.getByLabel('Delivery location', { exact: false }).selectOption('Pune, Maharashtra');
await page.getByRole('button', { name: /Publish & Find Suppliers/i }).click();
await page.waitForTimeout(5000);

// identify the requirement we just created
const reqs = unwrap((await j('/api/buyer/requirements', token)).body);
const reqList = Array.isArray(reqs) ? reqs : (reqs?.requirements ?? []);
const newest = reqList.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
const code = newest?.requirementCode;
console.log('   created:', code, newest?.quantity, newest?.unit, newest?.cropName, '| status', newest?.status);

// ---------- 2. open its matches --------------------------------------------
log('open matches for ' + code);
await goto(page, '/buyer/requirements', { wait: 2500 });
const card = page.locator('div.rounded-2xl.border').filter({ hasText: code }).first();
await card.getByRole('button', { name: /View matches/i }).first().click();
await page.waitForTimeout(3500);
const matchCount = await page.getByText(/Supplier/i).count();
console.log('   matches view opened (supplier labels seen:', matchCount + ')');

// ---------- 3. build the proposal ------------------------------------------
log('build procurement proposal');
const buildBtn = page.getByRole('button', { name: /Build procurement proposal/i });
await buildBtn.waitFor({ timeout: 15000 });
await buildBtn.click();
await page.waitForTimeout(4000);
await shot(page, 'ui2_proposals');

// ---------- 4. accept & reserve --------------------------------------------
log('accept & reserve');
const acceptBtn = page.getByRole('button', { name: /Accept & Reserve/i }).first();
await acceptBtn.waitFor({ timeout: 15000 });
await acceptBtn.click();
await page.waitForTimeout(5000);

const orders = unwrap((await j('/api/buyer/orders', token)).body);
const orderList = Array.isArray(orders) ? orders : (orders?.orders ?? []);
// The parent procurement order (KNX-PROC-*) carries the escrow; the child
// KNX-ALLOC-* rows are per-supplier allocations and have no escrow of their own.
const procOrders = orderList.filter((o) => String(o.orderNumber || '').includes('PROC'));
const newOrder = procOrders.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
console.log('   newest procurement order:', newOrder?.orderNumber, '| status', newOrder?.status, '| id', newOrder?.id);

// ---------- 5. pay now ------------------------------------------------------
log('pay now on /buyer/payments');
await goto(page, '/buyer/payments', { wait: 3500 });
const payCard = page.locator('div.rounded-xl').filter({ hasText: newOrder?.id ?? '' }).first();
const payBtn = (await payCard.count()) ? payCard.getByRole('button', { name: /Pay Now/i }) : page.getByRole('button', { name: /Pay Now/i });
await payBtn.first().click();
await page.waitForTimeout(5000);
await shot(page, 'ui2_after_pay');

// ---------- 6. verify escrow ------------------------------------------------
log('verify escrow state');
const esc = unwrap((await j(`/api/escrow/${newOrder?.id}`, token)).body);
const escStatus = esc?.status ?? esc?.escrow?.status;
console.log('   escrow status:', escStatus);

const d = diag(page);
const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
const health = await pageHealth(page);
console.log('\n--- FINAL UI HEALTH ---');
console.log('h1:', health.h1, '| bodyLen:', health.bodyLen, '| consoleErrors:', conErr.length, '| pageErrors:', d.pageErrors.length);
conErr.slice(0, 5).forEach((e) => console.log('   CON:', e.slice(0, 200)));
d.pageErrors.slice(0, 3).forEach((e) => console.log('   PAGEERR:', e.slice(0, 200)));

const ok = !!newOrder && (escStatus === 'HELD' || escStatus === 'RELEASED') && conErr.length === 0;
console.log('\nRESULT:', ok ? '✅ full UI journey works (create→match→proposal→accept→pay)' : '❌ journey incomplete');
await close(page);
process.exit(ok ? 0 : 1);
