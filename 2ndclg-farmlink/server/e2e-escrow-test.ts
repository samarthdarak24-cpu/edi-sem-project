// E2E test: full escrow + blockchain order lifecycle
const API = 'http://localhost:3001/api';
const ids = { farmerId: 'cmtbh96it0005yiaw0pkde4at', buyerId: 'cmtbh96si001dyiawu7lf4avo', cropId: 'cmtbh96jq000byiawsy3gtjyp' };

async function api(method: string, path: string, body?: any) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

const log = (label: string, data: any) => console.log(`\n=== ${label} ===\n${JSON.stringify(data).slice(0, 500)}`);

// 1. Login (auth disabled — anything works)
const login = await api('POST', '/auth/login', { email: 'e2e-test@test.com', password: 'x', role: 'BUYER' });
log('1. LOGIN', { status: login.status, hasToken: !!login.json.token });
const TOKEN = login.json.token || login.json.accessToken;

async function authed(method: string, path: string, body?: any) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

// 2. Create order → PENDING_PAYMENT
const order = await authed('POST', '/orders', {
  buyerId: ids.buyerId,
  farmerId: ids.farmerId,
  items: [{ cropId: ids.cropId, quantity: 100, pricePerUnit: 2700 }],
  shippingAddress: 'Warehouse 12, APMC Market, Pune',
});
log('2. CREATE ORDER', { status: order.status, orderNumber: order.json.orderNumber, statusField: order.json.status, total: order.json.totalAmount });
const orderId = order.json.id;

// 3. Pay → escrow HELD, order CONFIRMED
const pay = await authed('POST', `/orders/${orderId}/pay`, { method: 'UPI' });
log('3. PAY', { status: pay.status, gatewayRef: pay.json.gatewayReference, escrowStatus: pay.json.escrow?.status });

// 4. Check escrow
const escrow1 = await authed('GET', `/escrow/${orderId}`);
log('4. ESCROW AFTER PAY', { status: escrow1.json.status, amount: escrow1.json.amount, provider: escrow1.json.paymentProvider, ref: escrow1.json.paymentReference, auditActions: escrow1.json.auditLogs?.map((a: any) => a.action) });

// 5. Walk the fulfillment lifecycle
for (const s of ['QUALITY_VERIFIED', 'PICKUP_SCHEDULED', 'IN_TRANSIT', 'DELIVERED']) {
  const r = await authed('PATCH', `/orders/${orderId}/status`, { status: s });
  log(`5. STATUS → ${s}`, { status: r.status, orderStatus: r.json.status, deliveredAt: r.json.deliveredAt });
}

// 6. Buyer confirms delivery → escrow released, order COMPLETED
const confirm = await authed('POST', `/orders/${orderId}/confirm-delivery`);
log('6. CONFIRM DELIVERY', { status: confirm.status, escrowStatus: confirm.json.escrow?.status, message: confirm.json.message });

// 7. Final state
const final = await authed('GET', `/orders/${orderId}`);
log('7. FINAL ORDER', { status: final.json.status, paymentStatus: final.json.payment?.status, timeline: final.json.timeline?.map((t: any) => `${t.status}: ${t.note}`.slice(0, 70)) });

// 8. Blockchain records for this order
const records = await authed('GET', '/blockchain/records');
const orderRecords = (Array.isArray(records.json) ? records.json : []).filter((r: any) => r.entityId === orderId);
log('8. BLOCKCHAIN PROOFS', orderRecords.map((r: any) => ({ block: r.blockNumber, event: JSON.parse(r.data).event, hash: r.hash.slice(0, 14) + '…' })));

// 9. Chain integrity
const verify = await authed('GET', '/blockchain/verify');
log('9. CHAIN INTEGRITY', verify.json);

// 10. Dispute flow on a second order
const order2 = await authed('POST', '/orders', {
  buyerId: ids.buyerId, farmerId: ids.farmerId,
  items: [{ cropId: ids.cropId, quantity: 50, pricePerUnit: 2500 }],
  shippingAddress: 'Warehouse 3, Mumbai',
});
await authed('POST', `/orders/${order2.json.id}/pay`, { method: 'UPI' });
await authed('PATCH', `/orders/${order2.json.id}/status`, { status: 'DELIVERED' });
const dispute = await authed('POST', `/escrow/${order2.json.id}/dispute`, { reason: 'Produce damaged on arrival', description: '15% of tomatoes bruised', evidence: ['photo1.jpg', 'photo2.jpg'] });
log('10a. RAISE DISPUTE', { status: dispute.status, disputeId: dispute.json.id, disputeStatus: dispute.json.status });
const order2After = await authed('GET', `/orders/${order2.json.id}`);
log('10b. ORDER AFTER DISPUTE', { status: order2After.json.status });
const resolved = await authed('POST', `/disputes/${dispute.json.id}/resolve`, { resolution: 'SPLIT_SETTLEMENT', refundAmount: 18750, notes: 'Verified damage photos; partial refund fair' });
log('10c. RESOLVE DISPUTE', { status: resolved.status, resolution: resolved.json.resolution, refund: resolved.json.refundAmount });
const escrow2 = await authed('GET', `/escrow/${order2.json.id}`);
log('10d. ESCROW AFTER RESOLUTION', { status: escrow2.json.status, refundReason: escrow2.json.refundReason });
