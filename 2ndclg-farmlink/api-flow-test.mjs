// Backend contract test for the farmer/buyer/FPO order->payment flow.
// Uses Node 22 global fetch directly against the live API on 3011.
const B = 'http://localhost:3011/api';

async function login(email, pw) {
  const r = await fetch(`${B}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: pw }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`login ${email} -> ${r.status} ${JSON.stringify(j)}`);
  return j.token;
}

function auth(token) { return { Authorization: `Bearer ${token}` }; }

async function call(method, path, token, body) {
  const res = await fetch(`${B}${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? auth(token) : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data; try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const log = [];
function rec(name, ok, detail) { log.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`); }

(async () => {
  const farmerTok = await login('samarth@kisanexus.com', 'password123');
  const fpoTok = await login('sahyadri@kisanexus.com', 'password123');
  const buyerTok = await login('rajesh@freshmart.com', 'password123');
  rec('login (3 roles)', true, 'tokens obtained');

  // 1. FARMER create produce
  try {
    const r = await call('POST', '/farmer/produce', farmerTok, {
      cropName: 'TestTomato', quantity: 500, expectedPrice: 25, unit: 'kg',
      location: 'Nashik', qualityGrade: 'A', harvestDate: '2026-10-01', status: 'ACTIVE',
    });
    const listing = r.data?.data || r.data;
    rec('farmer create produce', r.status === 201, `status=${r.status} id=${listing?.id || 'none'}`);
    var newListingId = listing?.id;
  } catch (e) { rec('farmer create produce', false, e.message); }

  // 2. MARKETPLACE listings (buyer view)
  try {
    const r = await call('GET', '/buyer/marketplace', buyerTok);
    const arr = r.data?.data?.listings || r.data?.listings || r.data?.data || [];
    rec('buyer marketplace GET', r.status === 200, `status=${r.status} count=${Array.isArray(arr) ? arr.length : 'n/a'}`);
    var listings = Array.isArray(arr) ? arr : [];
  } catch (e) { rec('buyer marketplace GET', false, e.message); }

  // 3. BUYER place order on first available listing (prefer the one we just created)
  let orderId = null;
  const target = (listings.find(l => l.id === newListingId)) || listings[0];
  if (target) {
    try {
      const r = await call('POST', '/orders', buyerTok, {
        produceId: target.id, quantity: 10, deliveryLocation: 'Mumbai, Maharashtra',
      });
      const o = r.data?.data || r.data;
      rec('buyer place order', r.status === 201 || r.status === 200, `status=${r.status} orderId=${(o && o.id) || 'none'} msg=${r.data?.message || ''}`);
      orderId = o?.id || (r.data?.data?.id);
    } catch (e) { rec('buyer place order', false, e.message); }
  } else {
    rec('buyer place order', false, 'no listing available to order');
  }

  // 4. BUYER pay
  if (orderId) {
    try {
      const r = await call('POST', `/orders/${orderId}/pay`, buyerTok, { method: 'UPI' });
      rec('buyer pay order', r.status === 200, `status=${r.status} msg=${r.data?.message || ''} statusField=${r.data?.data?.status || ''}`);
    } catch (e) { rec('buyer pay order', false, e.message); }
  } else {
    rec('buyer pay order', false, 'no order created');
  }

  // 5. FPO orders + inventory
  try {
    const r = await call('GET', '/fpo/orders', fpoTok);
    const arr = r.data?.data?.orders || r.data?.orders || r.data?.data || [];
    rec('fpo orders GET', r.status === 200, `status=${r.status} count=${Array.isArray(arr) ? arr.length : 'n/a'} msg=${r.data?.message || ''}`);
  } catch (e) { rec('fpo orders GET', false, e.message); }

  try {
    const r = await call('GET', '/fpo/inventory', fpoTok);
    rec('fpo inventory GET', r.status === 200, `status=${r.status} msg=${r.data?.message || ''}`);
  } catch (e) { rec('fpo inventory GET', false, e.message); }

  // 6. FPO profile
  try {
    const r = await call('GET', '/fpo/profile', fpoTok);
    rec('fpo profile GET', r.status === 200, `status=${r.status} msg=${r.data?.message || ''}`);
  } catch (e) { rec('fpo profile GET', false, e.message); }

  const failed = log.filter(l => !l.ok);
  console.log(`\n=== SUMMARY: ${log.length - failed.length}/${log.length} passed, ${failed.length} failed ===`);
  if (failed.length) { console.log('FAILURES:'); failed.forEach(f => console.log(' - ' + f.name + ': ' + f.detail)); }
})().catch(e => { console.error('FATAL', e); process.exit(1); });
