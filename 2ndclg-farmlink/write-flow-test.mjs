// End-to-end write-flow test: create listing -> order -> pay -> ship -> confirm
const BASE = (process.env.API_ORIGIN || 'http://localhost:3011') + '/api';

const login = async (email, role) => {
  const r = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo', role }),
  });
  return (await r.json()).token;
};

const call = async (method, path, token, body) => {
  const r = await fetch(BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = t.slice(0, 120); }
  return { status: r.status, body: j };
};

const farmer = await login('farmer@demo.com', 'FARMER');
const buyer = await login('buyer@demo.com', 'BUYER');

console.log('--- 1. Farmer creates a listing ---');
const cropList = await call('GET', '/crops', farmer);
const crops = cropList.body?.data?.crops || cropList.body?.data || cropList.body || [];
const crop = Array.isArray(crops) ? crops[0] : { id: 'x', name: 'Tomato' };
const create = await call('POST', '/marketplace/listings', farmer, {
  cropId: crop.id,
  cropName: crop.name,
  quantity: 100,
  expectedPrice: 2500,
  location: 'Nashik, Maharashtra',
  harvestDate: '2026-10-01',
  images: [],
});
console.log(create.status, JSON.stringify(create.body).slice(0, 220));
const listingId = create.body?.data?.id || create.body?.id;
console.log('listingId:', listingId);

console.log('\n--- 2. Buyer places an order ---');
let orderId = null;
if (listingId) {
  const order = await call('POST', '/buyer/orders', buyer, {
    listingId,
    quantity: 10,
    deliveryLocation: 'Pune, Maharashtra',
  });
  console.log(order.status, JSON.stringify(order.body).slice(0, 280));
  orderId = order.body?.data?.id || order.body?.id;
} else {
  console.log('skipped - listing not created');
}

console.log('\n--- 3. Buyer pays (escrow hold) ---');
if (orderId) {
  const pay = await call('POST', `/orders/${orderId}/pay`, buyer, { method: 'UPI' });
  console.log('pay:', pay.status, JSON.stringify(pay.body).slice(0, 260));
  const esc = await call('GET', `/escrow/${orderId}`, buyer);
  console.log('escrow:', esc.status, JSON.stringify(esc.body).slice(0, 200));
} else {
  console.log('skipped - no orderId');
}

console.log('\n--- 4. Farmer advances order status ---');
if (orderId) {
  for (const st of ['CONFIRMED', 'PREPARING', 'SHIPPED', 'DELIVERED']) {
    const s = await call('PATCH', `/orders/${orderId}/status`, farmer, { status: st });
    console.log(st.padEnd(11), '->', s.status, JSON.stringify(s.body).slice(0, 100));
  }
} else {
  console.log('skipped - no orderId');
}

console.log('\n--- 5. Buyer confirms delivery (escrow release) ---');
if (orderId) {
  const c = await call('POST', `/buyer/orders/${orderId}/confirm-delivery`, buyer, {});
  console.log(c.status, JSON.stringify(c.body).slice(0, 280));
  const esc2 = await call('GET', `/escrow/${orderId}`, buyer);
  console.log('escrow after:', esc2.status, JSON.stringify(esc2.body).slice(0, 220));
} else {
  console.log('skipped - no orderId');
}

console.log('\n--- 6. Quality scan ---');
const q = await call('POST', '/quality/analyze', farmer, {
  imageUrl: 'https://example.com/t.jpg',
  cropId: crop.id,
  cropName: crop.name,
});
console.log(q.status, JSON.stringify(q.body).slice(0, 260));

console.log('\n--- 7. Blockchain integrity after writes ---');
const b = await call('GET', '/blockchain/verify', farmer);
console.log(b.status, JSON.stringify(b.body).slice(0, 260));
