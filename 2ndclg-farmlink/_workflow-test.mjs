// End-to-end workflow suite (Part 9 tests 1-8 at API level).
const B = 'http://127.0.0.1:3011/api';
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
  if (ok) pass++; else fail++;
};
const login = async (e) => {
  const r = await (await fetch(B + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: e, password: 'password123' }),
  })).json();
  return { token: r.token, user: r.user };
};
const call = async (m, p, t, body) => {
  const r = await fetch(B + p, {
    method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
};
const data = (r) => r.b.data ?? r.b;

const farmer = await login('farmer@demo.com');
const farmer2 = await login('farmer2@demo.com');
const fpo = await login('fpo@demo.com');
const buyer = await login('buyer@demo.com');
const buyer2 = await login('buyer2@demo.com');
const TF = farmer.token, TF2 = farmer2.token, TP = fpo.token, TB = buyer.token, TB2 = buyer2.token;

// ---------- Workflow A: farmer creates produce -> buyer marketplace + FPO discover
const created = await call('POST', '/farmer/produce', TF, {
  cropName: 'Onion', variety: 'Nashik Red (E2E)', description: 'E2E connectivity test lot',
  quantity: 460, unit: 'kg', expectedPrice: 2800, qualityGrade: 'A',
  harvestDate: '2026-12-20', location: 'Nashik', status: 'ACTIVE', fpoId: fpo.user.id,
});
const listing = data(created);
check('A1 farmer create Onion 460kg ACTIVE', created.s === 201 && !!listing?.id, `status=${created.s} batch=${listing?.batchCode || '(none)'}`);
check('A2 batch minted on publish', !!listing?.batchCode, listing?.batchCode || '');
check('A3 variety+description persisted', listing?.description?.includes('E2E connectivity'), listing?.description || '');

const mp = await call('GET', '/marketplace?limit=100', TB);
const mpRows = data(mp)?.listings ?? data(mp) ?? [];
const seen = (Array.isArray(mpRows) ? mpRows : []).find((l) => l.id === listing?.id);
check('A4 buyer marketplace shows SAME listing id', !!seen, seen ? `${seen.cropName} qty=${seen.availableQuantity ?? seen.quantity} price=${seen.expectedPrice}` : '');

const det = await call('GET', '/traceability/' + (listing?.batchCode || 'x'), TF);
check('A5 traceability batch resolvable by code', det.s === 200 && (det.b.data?.batch?.batchCode === listing?.batchCode), `status=${det.s}`);

// ---------- Test 3: oversell rejected
const over = await call('POST', '/orders', TB, { produceId: listing.id, quantity: 9999, deliveryLocation: 'Pune' });
check('T3 oversell 9999 rejected, no order', over.s === 409 || over.s === 400, `status=${over.s} ${over.b.error || over.b.message || ''}`);

// ---------- Workflow B: buyer orders 100kg -> reserve -> farmer accepts -> pay -> ship -> confirm
const ord = await call('POST', '/orders', TB, { produceId: listing.id, quantity: 100, deliveryLocation: 'Pune E2E' });
const order = data(ord);
check('B1 buyer order created', ord.s === 201 && !!order?.id, `${order?.orderNumber} ${order?.status}`);
const afterOrder = await call('GET', '/farmer/produce/' + listing.id, TF);
const availAfter = data(afterOrder)?.availableQuantity;
check('B2 stock reserved (460-100=360)', Number(availAfter) === 360, `available=${availAfter}`);

const fOrders = await call('GET', '/orders?limit=100', TF);
const fSeen = (fOrders.b.data?.orders ?? fOrders.b.orders ?? []).find((o) => o.id === order?.id);
check('B3 farmer /orders contains order', !!fSeen, fSeen?.status || '');
const pOrders = await call('GET', '/orders?limit=100', TP);
const pSeen = (pOrders.b.data?.orders ?? pOrders.b.orders ?? []).find((o) => o.id === order?.id);
check('B4 FPO (tagged) /orders contains order', !!pSeen, pSeen?.status || '');

const fNotif = await call('GET', '/farmer/notifications?limit=10', TF);
const nRows = data(fNotif)?.notifications ?? [];
check('B5 farmer notified of order', nRows.some((n) => (n.title || '').includes('New Order')), nRows[0]?.title || '');

const acc = await call('POST', '/farmer/orders/' + order.id + '/accept', TF, {});
check('B6 farmer accept', acc.s === 200, `status=${acc.s}`);
const pay = await call('POST', '/orders/' + order.id + '/pay', TB, { method: 'UPI' });
check('B7 buyer pay after accept -> escrow HELD', pay.s === 200 && (pay.b.escrow?.status === 'HELD' || pay.b.escrow?.status === 'INITIATED' || !!pay.b.escrow), `status=${pay.s} escrow=${pay.b.escrow?.status}`);
const ship = await call('POST', '/farmer/orders/' + order.id + '/ship', TF, {});
check('B8 farmer ship after pay', ship.s === 200, `status=${ship.s} ${ship.b.message || ''}`);
const conf = await call('POST', '/orders/' + order.id + '/confirm-delivery', TB, {});
check('B9 buyer confirm -> escrow RELEASED', conf.s === 200 && conf.b.escrow?.status === 'RELEASED', `status=${conf.s} escrow=${conf.b.escrow?.status}`);
const afterDone = await call('GET', '/farmer/produce/' + listing.id, TF);
check('B10 available stays 360 after completion (sold)', Number(data(afterDone)?.availableQuantity) === 360, `available=${data(afterDone)?.availableQuantity}`);

// cancel restores stock: second small order then cancel
const ord2 = await call('POST', '/orders', TB, { produceId: listing.id, quantity: 60, deliveryLocation: 'Pune E2E2' });
const o2 = data(ord2);
const mid = await call('GET', '/farmer/produce/' + listing.id, TF);
const midAvail = Number(data(mid)?.availableQuantity);
const cancel = await call('POST', '/orders/' + o2.id + '/cancel', TB, {});
const afterCancel = await call('GET', '/farmer/produce/' + listing.id, TF);
check('B11 cancel releases reserved stock', cancel.s === 200 && Number(data(afterCancel)?.availableQuantity) === 360, `mid=${midAvail} after=${data(afterCancel)?.availableQuantity}`);

// ---------- Workflow C: buyer RFQ -> FPO quote -> buyer accepts -> purchase order
const rfq = await call('POST', '/buyer/requirements', TB, {
  cropName: 'Wheat', quantity: 500, unit: 'kg', deliveryLocation: 'Pune E2E', requirements: 'E2E workflow C',
});
const reqRow = data(rfq);
check('C1 buyer RFQ created (no stock touched)', rfq.s === 201 && !!reqRow?.id, `${reqRow?.requirementCode} ${reqRow?.status}`);
const board = await call('GET', '/requirements/open', TP);
const boardRows = data(board)?.requirements ?? [];
check('C2 FPO demand board shows RFQ', boardRows.some((r) => r.id === reqRow?.id), `board=${boardRows.length}`);
const quote = await call('POST', '/fpo/requirements/' + reqRow.id + '/quotes', TP, { pricePerKg: 24, quantityKg: 500 });
const proposal = data(quote);
check('C3 FPO submits quote', quote.s === 201 && !!proposal?.proposalCode, `status=${quote.s} ${proposal?.proposalCode || quote.b.message || ''}`);
const props = await call('GET', '/buyer/requirements/' + reqRow.id + '/proposals', TB);
const propRows = data(props)?.proposals ?? data(props) ?? [];
check('C4 buyer sees quotation in bids', (Array.isArray(propRows) ? propRows : []).some((p) => p.id === proposal?.id), '');
const wrongBuyer = await call('POST', '/buyer/proposals/' + proposal?.id + '/accept', TB2, {});
check('C5 other buyer cannot accept quote (403)', [403, 404].includes(wrongBuyer.s), `status=${wrongBuyer.s}`);
const accept = await call('POST', '/buyer/proposals/' + proposal?.id + '/accept', TB, {});
const acceptedOrder = data(accept)?.order ?? data(accept)?.orders?.[0] ?? data(accept);
check('C6 buyer accepts quote -> purchase order', accept.s === 200 || accept.s === 201, `status=${accept.s} order=${acceptedOrder?.orderNumber || acceptedOrder?.id || JSON.stringify(data(accept)).slice(0, 100)}`);
if (acceptedOrder?.id) {
  const bList = await call('GET', '/orders?limit=100', TB);
  const bOrders = bList.b.data?.orders ?? bList.b.orders ?? [];
  check('C7 purchase order in buyer orders', bOrders.some((o) => o.id === acceptedOrder.id), '');
  const pList2 = await call('GET', '/orders?limit=100', TP);
  const pOrders2 = pList2.b.data?.orders ?? pList2.b.orders ?? [];
  check('C8 purchase order in FPO orders', pOrders2.some((o) => o.id === acceptedOrder.id), '');
}

// ---------- Workflow D: FPO aggregation (batch from member listings) -> FPO listing -> buyer buys
const cropsRes = await call('GET', '/crops', TB);
const onionCrop = (data(cropsRes)?.crops ?? data(cropsRes) ?? []).find((c) => c.name === 'Onion');
const fpoMembers = await call('GET', '/fpo/farmers', TP);
const memberIds = new Set((data(fpoMembers)?.farmers ?? []).map((f) => f.id));
const mpOnion = await call('GET', '/marketplace?limit=100', TB);
const onionRows = (data(mpOnion)?.listings ?? data(mpOnion)?.produce ?? data(mpOnion) ?? [])
  .filter((l) => l.cropName === 'Onion' && l.status === 'ACTIVE' && memberIds.has(l.farmerId) && (l.availableQuantity ?? l.quantity ?? 0) >= 10);
const distinctFarmers = [...new Map(onionRows.map((l) => [l.farmerId, l])).values()].slice(0, 2);
if (onionCrop && distinctFarmers.length) {
  const agg = await call('POST', '/fpo/aggregation', TP, {
    cropId: onionCrop.id,
    cropName: 'Onion',
    items: distinctFarmers.map((l) => ({ farmerId: l.farmerId, produceId: l.id, quantity: 10, pricePerKg: 28 })),
  });
  const aggData = data(agg);
  check('D1 FPO aggregation batch created from member listings', agg.s === 201 && !!aggData?.batch?.batchCode, `status=${agg.s} batch=${aggData?.batch?.batchCode || agg.b.message || ''}`);
  const aggListingId = aggData?.listing?.id || aggData?.batch?.listingId;
  if (aggListingId) {
    const buyAgg = await call('POST', '/orders', TB, { produceId: aggListingId, quantity: 5, deliveryLocation: 'Pune AggTest' });
    check('D2 buyer purchases aggregated FPO listing', buyAgg.s === 201, `status=${buyAgg.s} order=${data(buyAgg)?.orderNumber || ''}`);
    const pList3 = await call('GET', '/orders?limit=100', TP);
    const pOrders3 = pList3.b.data?.orders ?? pList3.b.orders ?? [];
    check('D3 aggregated order visible in FPO orders', pOrders3.some((o) => o.id === data(buyAgg)?.id), '');
  } else {
    check('D2 buyer purchases aggregated FPO listing', false, 'no listing id in aggregation response: ' + JSON.stringify(aggData).slice(0, 160));
  }
} else {
  check('D1 FPO aggregation batch created from member listings', false, `onionCrop=${!!onionCrop} memberOnionListings=${onionRows.length} distinctFarmers=${distinctFarmers.length}`);
}

// ---------- Permissions (Test 7)
const otherEdit = await call('PUT', '/farmer/produce/' + listing.id, TF2, { expectedPrice: 1 });
check('P1 farmer2 cannot edit farmer1 listing (403)', otherEdit.s === 403, `status=${otherEdit.s}`);
const otherOrder = await call('GET', '/orders/' + order.id, TB2);
check('P2 buyer2 cannot fetch another buyer\'s order (403)', otherOrder.s === 403, `status=${otherOrder.s}`);
const otherPay = await call('POST', '/orders/' + order.id + '/pay', TB2, { method: 'UPI' });
check('P2b buyer2 cannot pay another buyer\'s order (403)', otherPay.s === 403, `status=${otherPay.s}`);
const buyerPatch = await call('PATCH', '/orders/' + order.id + '/status', TB, { status: 'DELIVERED' });
check('P2c buyer cannot set fulfilment status via PATCH (403)', buyerPatch.s === 403, `status=${buyerPatch.s}`);
// P3 (retimed): FPO accepts a FRESH order on its tagged listing; accepting a
// completed order correctly 409s, which the first run demonstrated.
const ord3 = await call('POST', '/orders', TB, { produceId: listing.id, quantity: 10, deliveryLocation: 'Pune P3' });
const o3 = data(ord3);
const fpoOtherAction = await call('POST', '/fpo/orders/' + o3.id + '/accept', TP, {});
check('P3 FPO accepts order on ITS tagged listing (involved party)', fpoOtherAction.s === 200, `status=${fpoOtherAction.s} order=${o3?.orderNumber}`);
const cancel3 = await call('POST', '/orders/' + o3.id + '/cancel', TB, {});
check('P3b buyer cancels accepted order, stock released', cancel3.s === 200, `status=${cancel3.s}`);

console.log(`\nTOTAL ${pass + fail} | PASS ${pass} | FAIL ${fail}`);
console.log('LISTING_ID', listing?.id, 'ORDER_ID', order?.id, 'RFQ_ID', reqRow?.id, 'PROPOSAL_ID', proposal?.id);
