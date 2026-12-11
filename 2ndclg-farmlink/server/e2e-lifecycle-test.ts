// E2E lifecycle test: order -> pay (escrow) -> deliver -> confirm -> release -> blockchain proofs
const BASE = 'http://localhost:3001';

async function j(method: string, path: string, body?: any, token?: string) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return data;
}

async function main() {
  // 1. Login (auth disabled — any credentials work)
  const login = await j('POST', '/api/auth/login', { email: 'e2e-final@test.com', password: 'x', role: 'BUYER' });
  const user = login.user || login.data?.user;
  const token = login.token || login.data?.token;
  console.log('1. Login OK. Keys:', Object.keys(login).join(','), '| user keys:', user ? Object.keys(user).join(',') : 'N/A');

  // 2. Find a buyer record for this user
  const buyer = user?.buyer || (await j('GET', '/api/debug/buyer?email=e2e-final@test.com').catch(() => null));
  console.log('2. Buyer:', buyer ? buyer.id : 'need fallback');

  // 3. Get a listing
  const listingsRaw = await j('GET', '/api/marketplace/listings');
  const listings = Array.isArray(listingsRaw) ? listingsRaw : listingsRaw.listings || listingsRaw.data || [];
  const listing = listings[0];
  console.log('3. Listing:', listing?.id, '| keys:', listing ? Object.keys(listing).slice(0, 15).join(',') : 'NONE');

  // 4. Create order
  const order = await j('POST', '/api/orders', {
    buyerId: buyer?.id || user.id,
    farmerId: listing.farmerId,
    items: [{ cropId: listing.cropId, listingId: listing.id, quantity: 5, pricePerUnit: listing.expectedPrice }],
    shippingAddress: 'E2E Test Warehouse, Pune',
  }, token);
  console.log(`4. Order ${order.orderNumber} status=${order.status} total=${order.totalAmount}`);

  // 5. Pay -> escrow funded
  const payRes = await j('POST', `/api/orders/${order.id}/pay`, {}, token);
  console.log('5. Pay:', JSON.stringify(payRes).slice(0, 200));
  const e1 = await j('GET', `/api/escrow/${order.id}`, undefined, token);
  console.log(`6. Escrow after pay: ${e1.status} provider=${e1.paymentProvider} ref=${e1.paymentReference}`);

  // 7. Farmer marks shipped + delivered
  await j('PATCH', `/api/orders/${order.id}/status`, { status: 'SHIPPED' }, token);
  await j('PATCH', `/api/orders/${order.id}/status`, { status: 'DELIVERED' }, token);
  const o1 = await j('GET', `/api/orders/${order.id}`, undefined, token);
  console.log(`7. After DELIVERED: order status=${o1.status || o1.order?.status}`);

  // 8. Buyer confirms delivery
  const confRes = await j('POST', `/api/orders/${order.id}/confirm-delivery`, {}, token);
  console.log('8. Confirm-delivery:', JSON.stringify(confRes).slice(0, 200));
  const e2 = await j('GET', `/api/escrow/${order.id}`, undefined, token);
  console.log(`9. Escrow after confirm: ${e2.status} buyerConfirmed=${e2.buyerConfirmed} autoReleaseAt=${e2.autoReleaseAt}`);

  // 10. Release
  await j('POST', `/api/escrow/${order.id}/release`, {}, token);
  const e3 = await j('GET', `/api/escrow/${order.id}`, undefined, token);
  const o2 = await j('GET', `/api/orders/${order.id}`, undefined, token);
  console.log(`10. Escrow after release: ${e3.status} | Order final status=${o2.status || o2.order?.status}`);

  // 11. Blockchain proofs
  const events = await j('GET', `/api/blockchain/orders/${order.id}/events`);
  console.log(`11. Blockchain proofs: ${events.length} event(s)`);
  for (const ev of events) {
    const d = JSON.parse(ev.data);
    console.log(`    block #${ev.blockNumber}: ${d.event} (${ev.entityType})`);
  }

  // 12. Chain integrity
  const v = await j('GET', '/api/blockchain/verify');
  console.log(`12. Chain valid: ${v.valid}`);

  process.exit(0);
}

main().catch((err) => { console.error('FAILED:', err.message); process.exit(1); });
