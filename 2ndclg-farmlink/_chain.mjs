// Authoritative backend chain test: requirement -> match -> proposal -> accept
// -> order -> pay -> deliver -> escrow release.
const API = 'http://localhost:3011/api';

async function login(email) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  const j = await r.json();
  if (!j.token) throw new Error(`login failed ${email}: ${JSON.stringify(j)}`);
  return j.token;
}

async function call(token, method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
  return { status: r.status, body: j };
}

const show = (label, r) => {
  const b = r.body;
  const brief = b?.success === false ? `ERR ${b.message}` : JSON.stringify(b?.data ?? b).slice(0, 220);
  console.log(`  [${r.status}] ${label} :: ${brief}`);
  return r;
};

(async () => {
  const buyer = await login('buyer@demo.com');
  const farmer = await login('farmer@demo.com');
  console.log('logged in buyer + farmer');

  // 1. Create requirement
  const req = await call(buyer, 'POST', '/buyer/requirements', {
    cropName: 'Tomato',
    quantity: 500,
    unit: 'kg',
    qualityRequired: 'A',
    minPrice: 30,
    maxPrice: 45,
    deliveryLocation: 'Pune',
    deliveryDistrict: 'Pune',
  });
  show('create requirement', req);
  const reqId = req.body?.data?.id;
  if (!reqId) { console.log('NO REQ ID — stop'); return; }

  // 2. Match
  show('match', await call(buyer, 'POST', `/buyer/requirements/${reqId}/match`, {}));
  const matches = await call(buyer, 'GET', `/buyer/requirements/${reqId}/matches`);
  show('matches', matches);

  // 3. Build proposal
  const prop = await call(buyer, 'POST', `/buyer/requirements/${reqId}/proposals`, {});
  show('build proposal', prop);
  const proposals = await call(buyer, 'GET', `/buyer/requirements/${reqId}/proposals`);
  show('list proposals', proposals);
  const plist = proposals.body?.data?.proposals ?? proposals.body?.data ?? [];
  const pid = plist[0]?.id;
  if (!pid) { console.log('NO PROPOSAL ID — stop'); return; }

  // 4. Accept proposal
  const acc = await call(buyer, 'POST', `/buyer/proposals/${pid}/accept`, {});
  show('accept proposal', acc);

  // 5. The accept response already carries the created order — trust it rather
  //    than guessing which row in the list corresponds to this requirement.
  const order = acc.body?.data?.order;
  console.log(`  created order=${order?.orderNumber} status=${order?.status} total=${order?.totalAmount}`);
  const oid = order?.id;
  if (!oid) { console.log('NO ORDER — stop'); return; }

  // 6. Pay -> escrow hold
  show('pay', await call(buyer, 'POST', `/orders/${oid}/pay`, { method: 'UPI' }));
  show('escrow', await call(buyer, 'GET', `/escrow/${oid}`));

  // 7. The seller dispatches: shipment creation is FARMER/FPO/ADMIN only, so the
  //    farmer whose lot was allocated performs it.
  const sellerId = order?.farmerId;
  let dispatchToken = farmer;
  try {
    const su = await call(farmer, 'GET', '/auth/me');
    console.log(`  farmer session ok: ${su.body?.data?.email ?? su.body?.email ?? '?'}`);
  } catch { /* ignore */ }

  const veh = await call(farmer, 'GET', '/logistics/vehicles');
  const vraw = veh.body?.data ?? [];
  const vlist = Array.isArray(vraw) ? vraw : (vraw.vehicles ?? []);
  const vid = vlist[0]?.id;
  console.log(`  vehicles=${vlist.length} first=${vid} seller=${sellerId}`);

  const created = await call(dispatchToken, 'POST', '/logistics/shipments', { orderId: oid, vehicleId: vid });
  show('create shipment', created);
  const ship = created.body?.data?.shipment;

  // 8. Seller advances the shipment to delivered.
  if (ship?.id) {
    for (const st of ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']) {
      show(`shipment -> ${st}`, await call(dispatchToken, 'PATCH', `/logistics/shipments/${ship.id}/status`, { status: st }));
    }
  } else {
    console.log('  no shipment created — cannot advance');
  }

  show('confirm delivery', await call(buyer, 'POST', `/orders/${oid}/confirm-delivery`, {}));

  // 9. Release escrow
  show('escrow release', await call(buyer, 'POST', `/escrow/${oid}/release`, {}));

  // 10. Final state
  const fin = await call(buyer, 'GET', `/buyer/orders/${oid}`);
  const o = fin.body?.data ?? {};
  console.log(`\nFINAL order status=${o.status} payment=${o.paymentStatus}`);
  show('escrow final', await call(buyer, 'GET', `/escrow/${oid}`));
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
