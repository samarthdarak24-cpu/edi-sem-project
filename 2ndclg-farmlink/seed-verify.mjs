// Data-integrity check for the demo dataset.
//
// The render smoke test proves screens don't crash; this proves the DATA behind
// them is coherent — that every role has its own records, that every order has
// the payment / escrow / shipment / trace rows its status implies, and that no
// row points at an id that doesn't exist.
import './harness-env.mjs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

let failures = 0;
let checks = 0;
function check(label, condition, detail = '') {
  checks += 1;
  if (condition) {
    console.log(`  ok    ${label}${detail ? `  (${detail})` : ''}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? `  (${detail})` : ''}`);
  }
}

function section(title) { console.log(`\n--- ${title} ---`); }

const store = await vite.ssrLoadModule('/src/system/store.ts');
const session = await vite.ssrLoadModule('/src/system/session.ts');
await store.whenReady;
const { db } = store;

const farmers = db.users.filter((u) => u.role === 'FARMER');
const fpos = db.users.filter((u) => u.role === 'FPO');
const buyers = db.users.filter((u) => u.role === 'BUYER');
const admins = db.users.filter((u) => u.role === 'ADMIN');

section('actors');
check('6 farmers seeded', farmers.length === 6, `${farmers.length}`);
check('2 FPOs seeded', fpos.length === 2, `${fpos.length}`);
check('3 buyers seeded', buyers.length === 3, `${buyers.length}`);
check('1 admin seeded', admins.length === 1, `${admins.length}`);
check('every farmer has a profile', db.farmers.length === 6, `${db.farmers.length}`);
check('every farmer has a farm', db.farms.length === 6, `${db.farms.length}`);
check('every farmer profile links to a user', db.farmers.every((f) => farmers.some((u) => u.id === f.userId)));
check('every FPO profile links to a user', db.fpos.every((f) => fpos.some((u) => u.id === f.userId)));

section('FPO membership');
const membersOf = (fpoId) => db.fpoFarmers.filter((m) => m.fpoId === fpoId).length;
check('FPO01 has 3 member farmers', membersOf('FPO01') === 3, `${membersOf('FPO01')}`);
check('FPO02 has 2 member farmers', membersOf('FPO02') === 2, `${membersOf('FPO02')}`);
check('1 farmer is independent (not in any FPO)', db.farmers.filter((f) => !db.fpoFarmers.some((m) => m.farmerId === f.id)).length === 1);
check('no farmer belongs to two FPOs', new Set(db.fpoFarmers.map((m) => m.farmerId)).size === db.fpoFarmers.length);
check('membership rows point at real farmers', db.fpoFarmers.every((m) => db.farmers.some((f) => f.id === m.farmerId)));

section('produce');
const farmerLots = db.produce.filter((p) => p.sellerType === 'FARMER');
const fpoLots = db.produce.filter((p) => p.sellerType === 'FPO');
check('farmer-owned listings exist', farmerLots.length >= 12, `${farmerLots.length}`);
check('FPO-owned listings exist', fpoLots.length >= 8, `${fpoLots.length}`);
check('every lot references a known crop', db.produce.every((p) => db.crops.some((c) => c.id === p.cropId)));
check('every lot resolves to a seller user id', db.produce.every((p) => session.sellerUserIdFor(p) !== ''));
check('FPO lots carry an fpoId', fpoLots.every((p) => !!p.fpoId));
check('farmer lots carry a farmerId', farmerLots.every((p) => !!p.farmerId));
check('availableQuantity never exceeds quantity', db.produce.every((p) => p.availableQuantity <= p.quantity));
check('zero-stock lots are marked SOLD_OUT', db.produce.every((p) => (p.availableQuantity === 0) === (p.status === 'SOLD_OUT')));
check('every farmer owns at least one lot', db.farmers.every((f) => farmerLots.some((p) => p.farmerId === f.id)));
check('both FPOs own lots', db.fpos.every((o) => fpoLots.some((p) => p.fpoId === o.id)));

section('quality certificates');
check('one certificate per lot', db.quality.length === db.produce.length, `${db.quality.length}/${db.produce.length}`);
check('certificates point at real lots', db.quality.every((q) => db.produce.some((p) => p.id === q.produceId)));
check('every certificate has a certificateId', db.quality.every((q) => !!q.certificateId));
check('every certificate carries a freshness score', db.quality.every((q) => typeof q.freshnessScore === 'number'));

section('aggregation + inventory');
check('aggregation batches exist', db.aggregationBatches.length >= 8, `${db.aggregationBatches.length}`);
check('every batch belongs to an FPO', db.aggregationBatches.every((b) => db.fpos.some((o) => o.id === b.fpoId)));
check('every batch has items', db.aggregationBatches.every((b) => db.aggregationItems.some((i) => i.batchId === b.id)));
check('batch totalQuantity equals the sum of its items', db.aggregationBatches.every((b) => b.totalQuantity === db.aggregationItems.filter((i) => i.batchId === b.id).reduce((s, i) => s + i.quantity, 0)));
check('aggregation items point at member farmers', db.aggregationItems.every((i) => db.fpoFarmers.some((m) => m.farmerId === i.farmerId && m.fpoId === db.aggregationBatches.find((b) => b.id === i.batchId)?.fpoId)));
check('aggregation items point at real produce', db.aggregationItems.every((i) => db.produce.some((p) => p.id === i.produceId)));
check('both FPOs hold inventory', db.fpos.every((o) => db.inventory.some((v) => v.fpoId === o.id)));
check('inventory rows reference known crops', db.inventory.every((v) => db.crops.some((c) => c.id === v.cropId)));

section('orders');
// 28, not 27: KNX-2026-1028 was added so FPO02 owns a realised (delivered)
// order of its own — without it FPO02's settlements and payouts screens had no
// settled row to show. The old count was simply never bumped.
check('orders seeded', db.orders.length === 28, `${db.orders.length}`);
check('every order references a real buyer', db.orders.every((o) => buyers.some((b) => b.id === o.buyerId)));
check('every order references a real seller', db.orders.every((o) => (o.sellerType === 'FPO' ? db.fpos.some((x) => x.id === o.sellerId) : db.farmers.some((f) => f.id === o.sellerId))));
check('every order has at least one item', db.orders.every((o) => o.items.length > 0));
check('item subtotals equal the order total', db.orders.every((o) => o.items.reduce((s, i) => s + (i.subtotal ?? 0), 0) === o.totalAmount));
check('item quantity x price equals subtotal', db.orders.every((o) => o.items.every((i) => Math.round(i.quantity * (i.price ?? 0)) === i.subtotal)));
check('every order has status history', db.orders.every((o) => db.orderHistory.some((h) => h.orderId === o.id)));
check('every order has a payment', db.orders.every((o) => db.payments.some((p) => p.orderId === o.id)));
check('every order has an escrow transaction', db.orders.every((o) => db.escrows.some((e) => e.orderId === o.id)));

section('order lifecycle coverage');
const STATUSES = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
STATUSES.forEach((s) => {
  const n = db.orders.filter((o) => o.status === s).length;
  check(`status ${s} has orders`, n > 0, `${n}`);
});

section('per-actor order coverage');
check('every buyer placed orders', buyers.every((b) => db.orders.some((o) => o.buyerId === b.id)), buyers.map((b) => `${b.name.split(' ')[0]}=${db.orders.filter((o) => o.buyerId === b.id).length}`).join(' '));
check('every farmer received orders', db.farmers.every((f) => db.orders.some((o) => o.sellerType === 'FARMER' && o.sellerId === f.id)));
check('both FPOs received orders', db.fpos.every((o2) => db.orders.some((o) => o.sellerType === 'FPO' && o.sellerId === o2.id)));

section('status-dependent invariants');
const delivered = db.orders.filter((o) => o.status === 'DELIVERED');
const cancelled = db.orders.filter((o) => o.status === 'CANCELLED');
check('delivered orders have deliveredAt', delivered.every((o) => !!o.deliveredAt));
check('delivered orders are PAID', delivered.every((o) => db.payments.find((p) => p.orderId === o.id)?.status === 'PAID'));
// Delivery is not payment: a delivered order's escrow sits at DELIVERY_VERIFIED
// and only moves to RELEASED once the buyer confirms receipt (POST
// /escrow/:orderId/verify-delivery). Asserting RELEASED here described a
// lifecycle the seed never had and never intended.
check('delivered orders verified escrow', delivered.every((o) => db.escrows.find((e) => e.orderId === o.id)?.status === 'DELIVERY_VERIFIED'));
check('no escrow is RELEASED before the buyer confirms', db.escrows.filter((e) => e.status === 'RELEASED').every((e) => {
  const o = db.orders.find((x) => x.id === e.orderId);
  return !!o && ['PAYMENT_RELEASED', 'COMPLETED', 'RESOLVED'].includes(o.status);
}));
check('delivered shipments are DELIVERED', delivered.every((o) => db.shipments.find((s) => s.orderId === o.id)?.status === 'DELIVERED'));
check('delivered orders have a review', delivered.every((o) => db.reviews.some((r) => r.orderId === o.id)), `${db.reviews.length} reviews`);
check('cancelled orders refunded payment', cancelled.every((o) => db.payments.find((p) => p.orderId === o.id)?.status === 'REFUNDED'));
check('cancelled orders refunded escrow', cancelled.every((o) => db.escrows.find((e) => e.orderId === o.id)?.status === 'REFUNDED'));
check('cancelled orders have no shipment', cancelled.every((o) => !db.shipments.some((s) => s.orderId === o.id)));
check('pending orders leave escrow INITIATED', db.orders.filter((o) => o.status === 'PENDING').every((o) => db.escrows.find((e) => e.orderId === o.id)?.status === 'INITIATED'));
check('in-flight orders hold funds in escrow', db.orders.filter((o) => ['ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED'].includes(o.status)).every((o) => db.escrows.find((e) => e.orderId === o.id)?.status === 'HELD'));
check('every escrow has an audit log', db.escrows.every((e) => db.escrowLogs.some((l) => l.escrowId === e.id)));
check('every order last history entry matches its status', db.orders.every((o) => {
  const hist = db.orderHistory.filter((h) => h.orderId === o.id).sort((a, b) => a.id.localeCompare(b.id));
  return hist[hist.length - 1]?.status === o.status;
}));

section('traceability');
check('one trace batch per order', db.traceBatches.length === db.orders.length, `${db.traceBatches.length}/${db.orders.length}`);
check('trace batches point at real produce', db.traceBatches.every((b) => db.produce.some((p) => p.id === b.produceId)));
check('every trace batch has events', db.traceBatches.every((b) => db.traceEvents.some((e) => e.batchId === b.id)));
check('every batch starts with HARVESTED', db.traceBatches.every((b) => {
  const ev = db.traceEvents.filter((e) => e.batchId === b.id).sort((a, c) => a.id.localeCompare(c.id));
  return ev[0]?.eventType === 'HARVESTED';
}));
check('delivered batches end with DELIVERED', db.traceBatches.filter((b) => b.orderId && db.orders.find((o) => o.id === b.orderId)?.status === 'DELIVERED').every((b) => {
  const ev = db.traceEvents.filter((e) => e.batchId === b.id).sort((a, c) => a.id.localeCompare(c.id));
  return ev[ev.length - 1]?.eventType === 'DELIVERED';
}));
check('FPO batches include an AGGREGATED step', db.traceBatches.filter((b) => !!b.fpoId).every((b) => db.traceEvents.some((e) => e.batchId === b.id && e.eventType === 'AGGREGATED')));
check('batch codes are unique', new Set(db.traceBatches.map((b) => b.batchCode)).size === db.traceBatches.length);

section('blockchain ledger');
const chain = [...db.blockchain].sort((a, b) => a.blockNumber - b.blockNumber);
check('ledger is non-empty', chain.length > 0, `${chain.length} blocks`);
check('block numbers are contiguous', chain.every((b, i) => b.blockNumber === i + 1));
check('genesis block has no previous hash', chain[0]?.previousHash === null);
check('hash chain links correctly', chain.every((b, i) => i === 0 || b.previousHash === chain[i - 1].hash));
check('every block hash is 64 hex chars', chain.every((b) => /^[0-9a-f]{64}$/.test(b.hash)));

section('notifications + AI recommendations');
check('every user has notifications', db.users.filter((u) => u.role !== 'ADMIN').every((u) => db.notifications.some((n) => n.userId === u.id)), `${db.notifications.length} total`);
check('every farmer has AI recommendations', farmers.every((u) => db.aiRecommendations.some((r) => r.targetUserId === u.id)));
check('every FPO has AI recommendations', fpos.every((u) => db.aiRecommendations.some((r) => r.targetUserId === u.id)));
check('every buyer has AI recommendations', buyers.every((u) => db.aiRecommendations.some((r) => r.targetUserId === u.id)));
check('recommendation types are valid RecType', db.aiRecommendations.every((r) => ['LIST_NOW', 'WAIT', 'BULK', 'PRICE_HOLD', 'REGION'].includes(r.type)));

section('requirements (RFQ)');
check('requirements seeded', db.requirements.length === 8, `${db.requirements.length}`);
check('every RFQ belongs to a real buyer', db.requirements.every((r) => buyers.some((b) => b.id === r.buyerId)));
check('RFQs are spread across buyers', new Set(db.requirements.map((r) => r.buyerId)).size === 3);
check('RFQ statuses are valid', db.requirements.every((r) => ['Open', 'Quoted', 'Closed'].includes(r.status)));

section('market prices');
check('prices cover 4 regions x 9 crops', db.marketPrices.length === 36, `${db.marketPrices.length}`);
check('price regions vary', new Set(db.marketPrices.map((p) => p.region)).size === 4);

section('session resolution (role isolation)');
const fpoActor = session.getActorIds('FPO');
const buyerActor = session.getActorIds('BUYER');
const farmerActor = session.getActorIds('FARMER');
check('FPO actor resolves to an FPO id', fpoActor.fpoId === 'FPO01', `${fpoActor.fpoId}`);
check('FPO actor has no farmer id', fpoActor.farmerId === '');
check('buyer actor resolves to a buyer id', buyerActor.buyerId === 'U-B001', `${buyerActor.buyerId}`);
check('buyer actor has no farmer id', buyerActor.farmerId === '');
check('farmer actor resolves to Samarth (U-F102)', farmerActor.userId === 'U-F102', `${farmerActor.userId}`);
check('farmer actor has a farmer id', farmerActor.farmerId === 'F102', `${farmerActor.farmerId}`);
check("FPO sees only its own members' farmers", db.fpoFarmers.filter((m) => m.fpoId === fpoActor.fpoId).every((m) => m.farmerId !== 'F106'));
check('scoping by sellerId partitions orders', db.orders.filter((o) => o.sellerId === 'F102').every((o) => o.sellerType === 'FARMER'));

console.log(`\nSEED_VERIFY checks=${checks} failures=${failures}`);
await vite.close();
process.exit(failures ? 1 : 0);
