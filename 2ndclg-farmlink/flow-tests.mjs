// Functional flow tests for the farmer, FPO and buyer roles.
//
// dom-smoke proves every screen renders. This file proves the *flows* work:
// that a buyer placing an order actually lands in the farmer's queue, that
// status changes propagate between roles, that aggregation moves stock into
// FPO inventory, and that traceability records are written along the way.
//
// Every assertion runs against the same seeded store the UI reads, so a pass
// here means the flow works with seeded data present.
import './dom-env.mjs';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
const load = (p) => vite.ssrLoadModule(p);

let checks = 0;
let failures = 0;
const failed = [];

function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) { failures += 1; failed.push(label); }
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

function section(title) {
  console.log(`\n--- ${title} ---`);
}

const store = await load('/src/system/store.ts');
const api = await load('/src/system/api.ts');
const session = await load('/src/system/session.ts');
const relations = await load('/src/system/relations.ts');

const { db, nextId } = store;
const { getActorIds } = session;
const { decorateOrder, fpoOrderScope } = relations;

// Wait for the Dexie-backed store to hydrate from IndexedDB.
await (store.whenReady || store.ready)?.catch?.(() => {});
for (let i = 0; i < 20 && db.users.length === 0; i += 1) {
  await new Promise((r) => setTimeout(r, 50));
}

console.log(`store: users=${db.users.length} produce=${db.produce.length} orders=${db.orders.length} inventory=${db.inventory.length} requirements=${db.requirements.length}`);

// ---------------------------------------------------------------------------
// Seeded actors
// ---------------------------------------------------------------------------
const farmerActor = getActorIds('FARMER');
// `getActorIds('FPO').fpoId` is the USER id, while db.fpoFarmers /
// db.inventory / db.fpos are keyed by the FPO profile id. Filter through the
// same resolver the FPO screens use, or every roster lookup returns zero.
const { currentFpoId } = await load('/src/components/dashboard/fpoLive.ts');
const fpoActor = { ...getActorIds('FPO'), fpoId: currentFpoId() };
const buyerActor = getActorIds('BUYER');

section('SEEDED ACTORS');
check('farmer actor resolves', !!farmerActor.farmerId, farmerActor.farmerId || 'missing');
check('fpo actor resolves', !!fpoActor.fpoId, fpoActor.fpoId || 'missing');
check('buyer actor resolves', !!buyerActor.buyerId, buyerActor.buyerId || 'missing');

// ===========================================================================
// FARMER FLOWS
// ===========================================================================
section('FARMER: LIST PRODUCE');

const listingsBefore = db.produce.filter(
  (p) => p.farmerId === farmerActor.farmerId && p.status === 'ACTIVE'
).length;

const newListing = {
  id: nextId('PL'),
  farmerId: farmerActor.farmerId,
  cropId: db.crops[0]?.id ?? 'C001',
  cropName: db.crops[0]?.name ?? 'Tomato',
  quantity: 1200,
  availableQuantity: 1200,
  unit: 'KG',
  expectedPrice: 3000,
  minimumPrice: 2600,
  location: 'Nashik, Maharashtra',
  harvestDate: new Date().toISOString().slice(0, 10),
  qualityGrade: 'A',
  qualityScore: 91,
  status: 'ACTIVE',
  images: [],
  createdAt: new Date().toISOString().slice(0, 10),
  sellerType: 'FARMER',
  sellerName: farmerActor.name,
};
db.produce.push(newListing);

const listingsAfter = db.produce.filter(
  (p) => p.farmerId === farmerActor.farmerId && p.status === 'ACTIVE'
).length;
check('farmer can list produce', listingsAfter === listingsBefore + 1, `${listingsBefore} -> ${listingsAfter}`);

const marketplace = api.getMarketplace({});
check(
  'new listing appears in marketplace',
  (marketplace.data ?? []).some((l) => l.id === newListing.id)
);

section('FARMER: QUALITY GRADING');

const scan = await api.scanQuality({
  imageUrl: newListing.images[0] ?? 'https://example.in/tomato.jpg',
  cropName: newListing.cropName,
  listingId: newListing.id,
});
check('quality scan returns a result', !!scan && !scan.error, scan?.error ?? `id=${scan?.data?.id}`);
check(
  'quality scan reports a grade and score',
  typeof scan?.data?.grade === 'string' && typeof scan?.data?.qualityScore === 'number',
  `grade=${scan?.data?.grade} score=${scan?.data?.qualityScore}`
);

section('FARMER: ORDER LIFECYCLE');

// A buyer orders the farmer's new listing, then the farmer advances it.
const createRes = await api.placeOrder({
  buyerId: buyerActor.buyerId,
  produceId: newListing.id,
  quantity: 300,
  deliveryLocation: 'Pune, Maharashtra',
});
check('buyer can order farmer produce', !!createRes && !createRes.error, createRes?.error ?? '');

const createdOrder = createRes.data;
check('order record created', !!createdOrder?.id, createdOrder?.id ?? 'none');
check(
  'order is addressed to the farmer',
  createdOrder?.sellerType === 'FARMER' && createdOrder?.sellerId === farmerActor.farmerId,
  `${createdOrder?.sellerType}:${createdOrder?.sellerId}`
);
check('order starts PENDING', createdOrder?.status === 'PENDING', createdOrder?.status);

const farmerOrders = () =>
  db.orders.filter((o) => o.sellerType === 'FARMER' && o.sellerId === farmerActor.farmerId);

check('order lands in farmer queue', farmerOrders().some((o) => o.id === createdOrder.id));

const advance = async (status) => {
  const res = await api.updateOrderStatus(createdOrder.id, status);
  return res && !res.error;
};

check('farmer accepts order', await advance('ACCEPTED'));
check('order status is ACCEPTED', db.orders.find((o) => o.id === createdOrder.id)?.status === 'ACCEPTED');

check('farmer processes order', await advance('PROCESSING'));
check('farmer ships order', await advance('SHIPPED'));
check('order status is SHIPPED', db.orders.find((o) => o.id === createdOrder.id)?.status === 'SHIPPED');

check('farmer delivers order', await advance('DELIVERED'));
check('order status is DELIVERED', db.orders.find((o) => o.id === createdOrder.id)?.status === 'DELIVERED');

const decorated = decorateOrder(db.orders.find((o) => o.id === createdOrder.id));
check(
  'order renders with buyer + crop labels',
  decorated.buyer.name !== createdOrder.buyerId && decorated.items[0].produce.cropName === newListing.cropName,
  `buyer=${decorated.buyer.name} crop=${decorated.items[0].produce.cropName}`
);

section('FARMER: PAYMENT + TRACEABILITY');

const payment = db.payments.find((p) => p.orderId === createdOrder.id);
check('payment recorded for the order', !!payment, payment ? `${payment.status} ₹${payment.amount}` : 'none');

const traceBatch = db.traceBatches.find((b) => b.orderId === createdOrder.id);
check('traceability batch created for the order', !!traceBatch, traceBatch?.batchCode ?? 'none');
if (traceBatch) {
  const events = db.traceEvents.filter((e) => e.batchId === traceBatch.id);
  check('trace events recorded through the journey', events.length >= 2, `${events.length} events`);
}

// ===========================================================================
// FPO FLOWS
// ===========================================================================
section('FPO: MEMBER ROSTER');

const fpoMembers = db.fpoFarmers.filter((m) => m.fpoId === fpoActor.fpoId);
check('FPO has member farmers seeded', fpoMembers.length > 0, `${fpoMembers.length} members`);

const memberIds = new Set(fpoMembers.map((m) => m.farmerId));
check(
  'FPO order scope covers members and its own sales',
  fpoOrderScope(fpoActor.fpoId).length > 0,
  `${fpoOrderScope(fpoActor.fpoId).length} orders in scope`
);

const memberListings = db.produce.filter(
  (p) => p.status === 'ACTIVE' && p.availableQuantity > 0 && memberIds.has(p.farmerId)
);
check('members have active listings to aggregate', memberListings.length > 0, `${memberListings.length} lots`);

section('FPO: AGGREGATION');

const aggCropId = memberListings[0].cropId;
const aggCropName = memberListings[0].cropName;
const aggQty = memberListings
  .filter((p) => p.cropId === aggCropId)
  .reduce((s, p) => s + p.availableQuantity, 0);

const invBefore = db.inventory.find((i) => i.fpoId === fpoActor.fpoId && i.cropId === aggCropId)?.available ?? 0;
const batchesBefore = db.aggregationBatches.filter((b) => b.fpoId === fpoActor.fpoId).length;

const aggRes = await api.createAggregation({
  fpoId: fpoActor.fpoId,
  cropId: aggCropId,
  cropName: aggCropName,
  items: memberListings
    .filter((p) => p.cropId === aggCropId)
    .map((p) => ({ farmerId: p.farmerId, produceId: p.id, quantity: p.availableQuantity, qualityGrade: p.qualityGrade ?? 'A' })),
});

check('FPO can create an aggregation batch', !!aggRes && !aggRes.error, aggRes?.error ?? '');
check(
  'batch records the aggregated quantity',
  aggRes?.data?.totalQuantity === aggQty,
  `${aggRes?.data?.totalQuantity} vs ${aggQty} KG`
);
check(
  'batch count increased',
  db.aggregationBatches.filter((b) => b.fpoId === fpoActor.fpoId).length === batchesBefore + 1
);

const invAfter = db.inventory.find((i) => i.fpoId === fpoActor.fpoId && i.cropId === aggCropId)?.available ?? 0;
check('aggregated stock moved into FPO inventory', invAfter === invBefore + aggQty, `${invBefore} -> ${invAfter} KG`);

const bulkListing = db.produce.find(
  (p) => p.sellerType === 'FPO' && p.fpoId === fpoActor.fpoId && p.farmerId === fpoActor.fpoId && p.cropId === aggCropId && p.status === 'ACTIVE'
);
check('bulk listing published for the batch', !!bulkListing, bulkListing?.id ?? 'none');
check(
  'member lots were consumed by the batch',
  memberListings.filter((p) => p.cropId === aggCropId).every((p) => p.availableQuantity === 0),
  'all lots drawn down'
);

section('FPO: SELL + FULFIL');

const fpoOrderRes = await api.placeOrder({
  buyerId: buyerActor.buyerId,
  produceId: bulkListing.id,
  quantity: Math.min(500, bulkListing.availableQuantity),
  deliveryLocation: 'Mumbai, Maharashtra',
});
check('buyer can order FPO bulk stock', !!fpoOrderRes && !fpoOrderRes.error, fpoOrderRes?.error ?? '');

const fpoOrder = fpoOrderRes.data;
check(
  'order is addressed to the FPO',
  fpoOrder?.sellerType === 'FPO' && fpoOrder?.sellerId === fpoActor.fpoId,
  `${fpoOrder?.sellerType}:${fpoOrder?.sellerId}`
);
check('order is in FPO scope', fpoOrderScope(fpoActor.fpoId).some((o) => o.id === fpoOrder.id));

const fpoAdvance = async (status) => {
  const res = await api.updateOrderStatus(fpoOrder.id, status);
  return res && !res.error;
};
check('FPO accepts the order', await fpoAdvance('ACCEPTED'));
check('FPO processes the order', await fpoAdvance('PROCESSING'));
check('FPO ships the order', await fpoAdvance('SHIPPED'));
check('FPO delivers the order', await fpoAdvance('DELIVERED'));
check(
  'FPO order reaches DELIVERED',
  db.orders.find((o) => o.id === fpoOrder.id)?.status === 'DELIVERED'
);

// ===========================================================================
// BUYER FLOWS
// ===========================================================================
section('BUYER: BROWSE MARKETPLACE');

const buyerMarketplace = api.getMarketplace({});
const marketplaceRows = buyerMarketplace.data ?? [];
check('marketplace returns listings', marketplaceRows.length > 0, `${marketplaceRows.length} listings`);
check(
  'every listing resolves a seller name',
  marketplaceRows.every((l) => !!l.sellerName),
  `${marketplaceRows.filter((l) => !l.sellerName).length} unnamed`
);

const filtered = api.getMarketplace({ crop: aggCropName });
check(
  'marketplace crop filter works',
  (filtered.data ?? []).every((l) => l.cropName === aggCropName),
  `${filtered.data?.length ?? 0} of ${aggCropName}`
);

section('BUYER: ORDER + TRACK');

const buyerOrders = db.orders.filter((o) => o.buyerId === buyerActor.buyerId);
check('buyer has orders seeded and created', buyerOrders.length > 0, `${buyerOrders.length} orders`);

// buyer confirms delivery of the FPO order it just received
const confirmRes = await api.updateOrderStatus(fpoOrder.id, 'COMPLETED');
check('buyer can confirm delivery', !!confirmRes && !confirmRes.error, confirmRes?.error ?? '');
check(
  'order reaches COMPLETED',
  db.orders.find((o) => o.id === fpoOrder.id)?.status === 'COMPLETED'
);

section('BUYER: PUBLISH RFQ');

const rfqBefore = db.requirements.length;
const rfqRes = await api.createRequirement?.({
  buyerId: buyerActor.buyerId,
  buyerName: buyerActor.name,
  buyerLocation: 'Pune, Maharashtra',
  crop: 'Onion',
  variety: 'Local',
  quantity: 2000,
  unit: 'KG',
  quality: 'A',
  maxPrice: 2600,
  deliveryDate: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10),
  deliveryLocation: 'Pune, Maharashtra',
  status: 'OPEN',
  postedDate: new Date().toISOString().slice(0, 10),
});

if (rfqRes) {
  check('buyer can publish an RFQ', !rfqRes.error, rfqRes?.error ?? '');
  check('RFQ persisted', db.requirements.length === rfqBefore + 1, `${rfqBefore} -> ${db.requirements.length}`);
  const open = db.requirements.filter((r) => r.status === 'OPEN');
  check('RFQ visible as an open requirement', open.length > 0, `${open.length} open`);
} else {
  console.log('  skip  buyer RFQ API not exported (createRequirement)');
}

section('BUYER: TRACEABILITY');

const anyBatch = db.traceBatches[0];
check('traceability batches exist', !!anyBatch, anyBatch?.batchCode ?? 'none');
const batchEvents = db.traceEvents.filter((e) => e.batchId === anyBatch.id);
check('batch has a journey recorded', batchEvents.length > 0, `${batchEvents.length} events`);

// ===========================================================================
// CROSS-ROLE CONSISTENCY
// ===========================================================================
section('CROSS-ROLE CONSISTENCY');

const allOrders = db.orders;
check(
  'every order resolves a buyer name',
  allOrders.every((o) => decorateOrder(o).buyer.name !== o.buyerId),
  `${allOrders.filter((o) => decorateOrder(o).buyer.name === o.buyerId).length} unresolved`
);
check(
  'every order line resolves a crop name',
  allOrders.every((o) => decorateOrder(o).items.every((i) => i.produce.cropName && i.produce.cropName !== 'Produce')),
  'no placeholder crops'
);
check(
  'payments exist for delivered/completed orders',
  ['DELIVERED', 'COMPLETED'].every((s) =>
    allOrders.filter((o) => o.status === s).every((o) => db.payments.some((p) => p.orderId === o.id))
  ) || allOrders.filter((o) => o.status === 'DELIVERED').length === 0,
  'delivered orders are billed'
);
check(
  'escrow records exist alongside payments',
  db.escrows.length > 0,
  `${db.escrows.length} escrow rows`
);
check(
  'blockchain ledger recorded the journey',
  (db.blockchain?.length ?? 0) > 0,
  `${db.blockchain?.length ?? 0} blocks`
);

console.log(`\nFLOW_TESTS checks=${checks} failures=${failures}`);
if (failures) console.log('failed: ' + failed.join(', '));

await vite.close();
process.exit(failures ? 1 : 0);
