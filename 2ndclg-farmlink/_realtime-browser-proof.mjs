// Browser-level real-time proof: with /farmer/orders open, an EXTERNAL order
// status write must make the page issue a fresh /api/orders request (WebSocket
// push -> syncNow) without any reload, and the new status must render.
import fs from 'node:fs';
import { chromium } from 'playwright';

const API = 'http://127.0.0.1:3011';
const BASE = 'http://127.0.0.1:5173';
const login = async (email) => fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password: 'password123' }),
}).then((r) => r.json());

const farmer = await login('farmer@demo.com');
const buyer = await login('buyer@demo.com');

// Pick an order belonging to the farmer that the buyer can see.
const orders = await fetch(`${API}/api/farmer/orders`, { headers: { authorization: `Bearer ${farmer.token}` } }).then((r) => r.json());
const list = orders?.data?.orders ?? orders?.orders ?? [];
const candidate = list.find((o) => ['CONFIRMED', 'SHIPPED', 'IN_TRANSIT', 'PENDING_PAYMENT', 'READY_FOR_DISPATCH'].includes(o.status));
if (!candidate) { console.log('NO SUITABLE ORDER'); process.exit(1); }
const original = candidate.status;
// Pick a target whose UI label is DIFFERENT from the original label (SHIPPED
// and IN_TRANSIT both render as "In Transit"), so rendering is provable.
const target = original === 'DELIVERED' ? 'CONFIRMED' : 'DELIVERED';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.addInitScript((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
  localStorage.setItem('kisanexus_mode', 'live');
}, farmer);

const apiCalls = [];
page.on('request', (r) => { if (r.url().includes('/api/orders')) apiCalls.push({ t: Date.now(), url: r.url() }); });

await page.goto(`${BASE}/farmer/orders`, { waitUntil: 'domcontentloaded', timeout: 90000 });
// Cold Vite compile can keep the splash screen up for a while; wait for the
// real orders view instead of assuming a fixed settle time.
await page.waitForFunction(() => {
  const ms = [...document.querySelectorAll('main')];
  return ms.some((m) => (m.innerText || '').includes('Total Orders'));
}, null, { timeout: 90000, polling: 300 }).catch(() => {});
await page.waitForTimeout(4000);
const baseline = apiCalls.length;
const before = await page.evaluate(() => document.body.innerText.includes(String(0).repeat(0)) ? '' : document.body.innerText.slice(0, 400));

// External write from a DIFFERENT session (buyer token) - no UI interaction.
const patch = await fetch(`${API}/api/orders/${candidate.id}/status`, {
  method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${buyer.token}` },
  body: JSON.stringify({ status: target }),
});
const patchStatus = patch.status;
await page.waitForTimeout(6000);
const after = apiCalls.length;
const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 2500));
// Read the badge on the card for THIS order (not just any "Delivered" chip).
const badge = await page.evaluate((num) => {
  const nodes = [...document.querySelectorAll('*')].filter(
    (el) => el.children.length === 0 && (el.textContent ?? '').includes(num),
  );
  let card = nodes[0]?.parentElement;
  for (let i = 0; i < 6 && card; i++, card = card.parentElement) {
    const t = card.innerText ?? '';
    if (t.includes('₹') || t.includes('Paid') || /Delivered|In Transit|Accepted|Preparing|New Order|Ready/.test(t)) {
      return t.replace(/\s+/g, ' ').slice(0, 220);
    }
  }
  return null;
}, candidate.orderNumber);
await page.screenshot({ path: 'reports/realtime-browser-proof.png' });

// Restore the original status so the demo dataset is unchanged.
await fetch(`${API}/api/orders/${candidate.id}/status`, {
  method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${buyer.token}` },
  body: JSON.stringify({ status: original }),
});

const result = {
  at: new Date().toISOString(), orderId: candidate.id, orderNumber: candidate.orderNumber,
  originalStatus: original, pushedStatus: target, patchStatus,
  apiCallsBefore: baseline, apiCallsAfter: after,
  reSyncTriggered: after > baseline,
  expectedLabel: target === 'DELIVERED' ? 'Delivered' : 'Accepted',
  orderCardText: badge,
  newStatusRendered: Boolean(badge && badge.includes(target === 'DELIVERED' ? 'Delivered' : 'Accepted')),
  excerpt: text.slice(0, 400),
};
fs.writeFileSync('reports/realtime-browser-proof.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
