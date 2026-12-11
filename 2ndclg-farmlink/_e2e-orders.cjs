const API = 'http://127.0.0.1:3011/api';
const PASS = 'password123';

async function login(email) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASS }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`login ${email}: ${r.status} ${JSON.stringify(j).slice(0, 150)}`);
  return j.token || j.data?.token;
}
const H = (t) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${t}` });

(async () => {
  const out = {};
  const fpoTok = await login('fpo@demo.com');
  const buyerTok = await login('buyer@demo.com');

  // 1. Create onion + tomato listings as the FPO (tests listing creation).
  async function makeListing(cropName, quantity, price) {
    const r = await fetch(`${API}/fpo/listings`, {
      method: 'POST', headers: H(fpoTok),
      body: JSON.stringify({ cropName, quantity, expectedPrice: price, unit: 'kg', location: 'Nashik, Maharashtra' }),
    });
    const j = await r.json();
    return { status: r.status, body: j };
  }
  const onionL = await makeListing('Onion', 500, 28);
  const tomatoL = await makeListing('Tomato', 400, 22);
  out.createListing = {
    onion: { status: onionL.status, id: onionL.body?.data?.id, msg: onionL.body?.message },
    tomato: { status: tomatoL.status, id: tomatoL.body?.data?.id, msg: tomatoL.body?.message },
  };
  const onionId = onionL.body?.data?.id;
  const tomatoId = tomatoL.body?.data?.id;
  if (!onionId || !tomatoId) { console.log(JSON.stringify(out, null, 2)); return; }

  // 2. Place both orders as the buyer.
  async function order(listingId, qty, label) {
    const r = await fetch(`${API}/orders`, {
      method: 'POST', headers: H(buyerTok),
      body: JSON.stringify({ produceId: listingId, quantity: qty, deliveryLocation: 'Pune, Maharashtra', notes: `E2E ${label} order` }),
    });
    const j = await r.json();
    return { status: r.status, id: j?.id, orderNumber: j?.orderNumber, error: j?.error, total: j?.totalAmount };
  }
  const onionOrder = await order(onionId, 40, 'onion');
  const tomatoOrder = await order(tomatoId, 30, 'tomato');
  out.placeOrder = { onionOrder, tomatoOrder };

  // 3. Visibility per role.
  async function listOrders(tok, path) {
    const r = await fetch(`${API}${path}`, { headers: H(tok) });
    const j = await r.json();
    const arr = j.orders ?? j.data?.orders ?? [];
    return {
      status: r.status,
      count: arr.length,
      hasOnion: arr.some((o) => o.id === onionOrder.id),
      hasTomato: arr.some((o) => o.id === tomatoOrder.id),
      latest: arr.slice(0, 3).map((o) => `${o.orderNumber}:${o.status}`),
    };
  }
  out.buyerOrders = await listOrders(buyerTok, '/buyer/orders?limit=200');
  out.buyerGeneric = await listOrders(buyerTok, '/orders?limit=200');
  out.fpoOrders = await listOrders(fpoTok, '/fpo/orders?limit=200');
  out.fpoGeneric = await listOrders(fpoTok, '/orders?limit=200');

  console.log(JSON.stringify(out, null, 2));
})();
