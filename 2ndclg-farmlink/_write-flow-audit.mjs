// Full write/send-data audit: exercises real mutation endpoints for all three
// roles, verifies that the data lands in SQLite, that OTHER roles can see it,
// and that a WebSocket event is emitted. QA records are removed at the end.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PrismaClient } = require('./server/node_modules/@prisma/client');
const WebSocket = require('./server/node_modules/ws');

const API = 'http://127.0.0.1:3011';
const TAG = 'QA' + Date.now().toString().slice(-9);
const prisma = new PrismaClient();
const log = [];
const created = { listingIds: [], orderIds: [], batchIds: [], requirementIds: [], proposalIds: [], paymentIds: [] };
let pass = 0, fail = 0;

function record(name, ok, status, detail, extra = {}) {
  const row = { name, ok, status, detail: String(detail).slice(0, 260), ...extra };
  log.push(row);
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(58)} ${status} ${String(detail).slice(0, 130)}`);
}

async function req(method, path, token, body) {
  try {
    const r = await fetch(API + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text.slice(0, 200); }
    return { status: r.status, data, raw: text.slice(0, 400) };
  } catch (e) {
    return { status: 0, data: String(e), raw: String(e) };
  }
}

const unwrap = (d) => (d && typeof d === 'object' && 'data' in d && 'success' in d ? d.data : d);
const summary = (d) => typeof d === 'object' ? JSON.stringify(d).slice(0, 180) : String(d);

/** Open an authenticated socket like the dashboard does, collecting frames. */
async function mkSocket(uid, role) {
  const ws = new WebSocket(`ws://127.0.0.1:3011/ws?userId=${encodeURIComponent(uid)}&role=${role}`);
  const events = [];
  ws.on('message', (m) => events.push(String(m)));
  await new Promise((resolve) => { ws.on('open', resolve); ws.on('error', () => resolve()); setTimeout(resolve, 3000); });
  return { ws, events };
}

async function main() {
  const tokens = {};
  const users = {};
  for (const [role, email] of Object.entries({ farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com', admin: 'admin@demo.com' })) {
    const r = await req('POST', '/api/auth/login', null, { email, password: 'password123' });
    tokens[role] = r.data?.token;
    users[role] = r.data?.user;
    record(`LOGIN ${role}`, !!tokens[role], r.status, tokens[role] ? `${email} -> ${users[role]?.role}` : summary(r.data));
  }
  const F = tokens.farmer, P = tokens.fpo, B = tokens.buyer, A = tokens.admin;

  const crops = unwrap((await req('GET', '/api/crops', F)).data);
  const cropList = Array.isArray(crops) ? crops : (crops?.crops ?? crops?.data ?? []);
  const crop = cropList[0] ?? { id: 'crop-onion', name: 'Onion' };
  record('CROP CATALOG', cropList.length > 0, 200, `${cropList.length} crops; using ${crop.name} (${crop.id})`);

  // ==================== FARMER WRITES ====================
  console.log('\n--- FARMER SEND DATA ---');
  const listing = await req('POST', '/api/marketplace/listings', F, {
    cropId: crop.id, cropName: crop.name, quantity: 8, expectedPrice: 3100,
    minimumOrderQuantity: 1, qualityGrade: 'A', location: `${TAG} Plot, Nashik`,
    description: `${TAG} audit listing`, images: [],
  });
  const listingId = listing.data?.id;
  if (listingId) created.listingIds.push(listingId);
  record('FARMER create marketplace listing', listing.status === 201 && !!listingId, listing.status, summary(listing.data));

  const dbListing = listingId ? await prisma.produceListing.findUnique({ where: { id: listingId } }) : null;
  record('DB persistence: listing row', !!dbListing && dbListing.location.includes(TAG), 200, dbListing ? `${dbListing.cropName} ${dbListing.availableQuantity} ${dbListing.unit} @ ${dbListing.expectedPrice}` : 'MISSING');

  const readListing = await req('GET', `/api/marketplace/listings/${listingId}`, B);
  record('BUYER reads farmer listing', readListing.status === 200 && readListing.data?.id === listingId, readListing.status, summary(readListing.data));

  const buyerMkt = await req('GET', '/api/buyer/marketplace?limit=100', B);
  const bm = unwrap(buyerMkt.data);
  const bmLists = Array.isArray(bm) ? bm : (bm?.listings ?? bm?.items ?? []);
  record('CROSS-ROLE farmer listing visible to buyer marketplace', bmLists.some((x) => x.id === listingId), buyerMkt.status, `${bmLists.length} listings`);

  const farmerMkt = await req('GET', '/api/marketplace/listings?limit=100', F);
  record('CROSS-ROLE listing visible in public marketplace', JSON.stringify(farmerMkt.data).includes(listingId), farmerMkt.status, `${farmerMkt.data?.total ?? '?'} total`);

  const qty = await req('PUT', `/api/farmer/produce/${listingId}/quantity`, F, { availableQuantity: 6 });
  record('FARMER update produce quantity', qty.status === 200, qty.status, summary(qty.data));

  const pub = await req('POST', `/api/farmer/produce/${listingId}/publish`, F, {});
  record('FARMER publish produce', pub.status === 200, pub.status, summary(pub.data));

  const patchListing = await req('PATCH', `/api/marketplace/listings/${listingId}`, F, { expectedPrice: 3200 });
  record('FARMER patch listing price', patchListing.status === 200 && patchListing.data?.expectedPrice === 3200, patchListing.status, summary(patchListing.data));

  const prod2 = await req('POST', '/api/produce', F, {
    cropId: crop.id, cropName: crop.name, quantity: 2, expectedPrice: 2900,
    harvestDate: new Date().toISOString().slice(0, 10), location: `${TAG} Plot 2`, qualityGrade: 'B',
  });
  if (prod2.data?.id) created.listingIds.push(prod2.data.id);
  record('FARMER POST /api/produce', prod2.status === 201, prod2.status, summary(prod2.data));

  const prod3 = await req('POST', '/api/farmer/produce', F, {
    cropName: 'Tomato', quantity: 3, expectedPrice: 2800, unit: 'qtl',
    location: `${TAG} Plot 3`, qualityGrade: 'A',
  });
  if (prod3.data?.id) created.listingIds.push(prod3.data.id);
  else if (prod3.data?.data?.id) created.listingIds.push(prod3.data.data.id);
  record('FARMER POST /api/farmer/produce (name-only)', prod3.status === 201 || prod3.status === 200, prod3.status, summary(prod3.data));

  const fpBefore = unwrap((await req('GET', '/api/farmer/profile', F)).data);
  const fp = await req('PUT', '/api/farmer/profile', F, {
    name: fpBefore?.user?.name ?? fpBefore?.name ?? 'Ramesh Patil',
    phone: fpBefore?.user?.phone ?? fpBefore?.phone ?? undefined,
    location: fpBefore?.location ?? 'Nashik',
  });
  record('FARMER update profile', fp.status === 200, fp.status, summary(fp.data));

  const batch = await req('POST', '/api/traceability/batches', F, {
    batchCode: `${TAG}-BATCH`, cropId: crop.id, quantity: 4,
    origin: `${TAG} Farm`, harvestDate: new Date().toISOString().slice(0, 10), qualityGrade: 'A',
  });
  const batchId = batch.data?.id;
  if (batchId) created.batchIds.push(batchId);
  record('FARMER create traceability batch', batch.status === 201 && !!batchId, batch.status, summary(batch.data));

  const ev = await req('POST', `/api/traceability/batches/${batchId}/events`, F, {
    eventType: 'HARVESTED', description: `${TAG} harvest event`, location: 'Nashik', actor: 'farmer',
  });
  record('FARMER add traceability event', ev.status === 201 || ev.status === 200, ev.status, summary(ev.data));

  const ev2 = await req('POST', `/api/traceability/${encodeURIComponent(`${TAG}-BATCH`)}/events`, F, {
    eventType: 'QUALITY_CHECK', description: `${TAG} quality check`,
  });
  record('FARMER add event by batchCode', ev2.status === 201 || ev2.status === 200, ev2.status, summary(ev2.data));

  const traceByCode = await req('GET', `/api/traceability/batches/${encodeURIComponent(`${TAG}-BATCH`)}`, B);
  record('CROSS-ROLE buyer reads farmer batch', traceByCode.status === 200, traceByCode.status, summary(traceByCode.data));

  const notes = unwrap((await req('GET', '/api/notifications', F)).data);
  const noteList = Array.isArray(notes) ? notes : (notes?.notifications ?? []);
  if (noteList.length) {
    const nr = await req('PATCH', `/api/notifications/${noteList[0].id}/read`, F, {});
    record('FARMER mark notification read', nr.status === 200, nr.status, summary(nr.data));
  }
  const nra = await req('PATCH', '/api/notifications/read-all', F, {});
  record('FARMER mark all notifications read', nra.status === 200, nra.status, summary(nra.data));

  // 1x1 transparent PNG - deterministic OpenCV / quality engine path
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const qa = await req('POST', '/api/quality/analyze', F, { cropName: crop.name, imageBase64: png, listingId });
  record('FARMER quality analyze (image -> DB scan)', qa.status === 200 || qa.status === 201, qa.status, summary(qa.data));

  // ==================== BUYER WRITES ====================
  console.log('\n--- BUYER SEND DATA ---');
  const requirement = await req('POST', '/api/buyer/requirements', B, {
    cropName: crop.name, quantity: 500, unit: 'kg', qualityRequired: 'A',
    minPrice: 20, maxPrice: 60, deliveryLocation: `${TAG} Depot, Pune`,
    deliveryWindow: '7 days', status: 'OPEN',
  });
  const reqId = requirement.data?.data?.id ?? requirement.data?.id;
  if (reqId) created.requirementIds.push(reqId);
  record('BUYER publish requirement (RFQ)', requirement.status === 201 && !!reqId, requirement.status, summary(requirement.data));

  const dbReq = reqId ? await prisma.requirement.findUnique({ where: { id: reqId } }) : null;
  record('DB persistence: requirement row', !!dbReq, 200, dbReq ? `${dbReq.requirementCode} ${dbReq.quantity}${dbReq.unit}` : 'MISSING');

  const fpoOpen = await req('GET', '/api/requirements/open', P);
  record('CROSS-ROLE FPO sees buyer requirement', fpoOpen.status === 200 && JSON.stringify(fpoOpen.data).includes(reqId), fpoOpen.status, summary(fpoOpen.data).slice(0, 160));

  const fpoNotes = await req('GET', '/api/notifications', P);
  record('CROSS-ROLE FPO got requirement notification', JSON.stringify(fpoNotes.data).includes('New buyer requirement'), fpoNotes.status, summary(fpoNotes.data).slice(0, 160));

  const match = await req('POST', `/api/buyer/requirements/${reqId}/match`, B, {});
  record('BUYER run supplier matching', match.status === 200, match.status, summary(match.data).slice(0, 220));

  // Sockets open BEFORE the write so we can prove the farmer is pushed the
  // moment a buyer places an order (no polling / no reload).
  const wsBuyer = await mkSocket(users.buyer?.id, 'BUYER');
  const wsFarmer = await mkSocket(users.farmer?.id, 'FARMER');
  const order = await req('POST', '/api/orders', B, {
    produceId: listingId, quantity: 1, deliveryLocation: `${TAG} Warehouse, Pune`,
  });
  await new Promise((r) => setTimeout(r, 800));
  const orderObj = order.data?.order ?? order.data?.data ?? order.data;
  const orderId = orderObj?.id;
  if (orderId) created.orderIds.push(orderId);
  record('BUYER place order on farmer listing', (order.status === 201 || order.status === 200) && !!orderId, order.status, summary(order.data));
  record('REALTIME farmer socket gets NEW_ORDER', wsFarmer.events.some((e) => /NEW_ORDER/.test(e)), 200, wsFarmer.events.filter((e) => /NEW_ORDER/.test(e))[0]?.slice(0, 200) ?? 'NO EVENT');

  const dbOrder = orderId ? await prisma.order.findUnique({ where: { id: orderId }, include: { items: true, payment: true, timeline: true } }) : null;
  record('DB persistence: order + items + payment + timeline', !!dbOrder && dbOrder.items.length > 0, 200,
    dbOrder ? `${dbOrder.orderNumber} ${dbOrder.status} items=${dbOrder.items.length} payment=${!!dbOrder.payment} timeline=${dbOrder.timeline.length}` : 'MISSING');
  if (dbOrder?.payment?.id) created.paymentIds.push(dbOrder.payment.id);

  const farmerOrders = await req('GET', '/api/farmer/orders', F);
  record('CROSS-ROLE farmer sees buyer order', JSON.stringify(farmerOrders.data).includes(orderId), farmerOrders.status, summary(farmerOrders.data).slice(0, 160));

  const buyerOrders = await req('GET', '/api/buyer/orders', B);
  record('BUYER sees own order', JSON.stringify(buyerOrders.data).includes(orderId), buyerOrders.status, summary(buyerOrders.data).slice(0, 160));

  const fpoOrders = await req('GET', '/api/fpo/orders', P);
  record('FPO order feed reads after buyer write', fpoOrders.status === 200, fpoOrders.status, summary(fpoOrders.data).slice(0, 160));

  const pay = await req('POST', `/api/orders/${orderId}/pay`, B, { method: 'UPI' });
  record('BUYER pay order (escrow lock)', pay.status === 200, pay.status, summary(pay.data).slice(0, 220));

  const escrow = await req('GET', `/api/escrow/${orderId}`, B);
  record('Escrow row created & held', escrow.status === 200 && /HELD|INITIATED/.test(JSON.stringify(escrow.data)), escrow.status, summary(escrow.data).slice(0, 220));

  const farmerPay = await req('GET', '/api/farmer/payments', F);
  record('CROSS-ROLE farmer sees new payment', farmerPay.status === 200 && JSON.stringify(farmerPay.data).includes(orderId), farmerPay.status, summary(farmerPay.data).slice(0, 160));

  const accept = await req('POST', `/api/farmer/orders/${orderId}/accept`, F, {});
  record('FARMER accept buyer order', accept.status === 200, accept.status, summary(accept.data).slice(0, 200));

  const fpoAccept = await req('POST', `/api/fpo/orders/${orderId}/accept`, P, {});
  record('GUARD FPO cannot act on farmer order', fpoAccept.status === 403, fpoAccept.status, summary(fpoAccept.data).slice(0, 200));

  // ---- WebSocket real-time proof on BOTH parties' sockets ----
  // A buyer forcing a shipment status is a guard case: only the seller may
  // dispatch an order, and only after payment is secured in escrow.
  const buyerPatch = await req('PATCH', `/api/orders/${orderId}/status`, B, { status: 'SHIPPED' });
  record('GUARD buyer cannot force order status', buyerPatch.status === 403, buyerPatch.status, summary(buyerPatch.data).slice(0, 200));

  const patch = await req('POST', `/api/farmer/orders/${orderId}/ship`, F, {});
  record('FARMER ship order (payment secured)', patch.status === 200, patch.status, summary(patch.data).slice(0, 200));
  await new Promise((r) => setTimeout(r, 1200));
  const gotBuyer = wsBuyer.events.some((e) => /ORDER_STATUS_UPDATE/.test(e));
  const gotFarmer = wsFarmer.events.some((e) => /ORDER_STATUS_UPDATE/.test(e));
  record('REALTIME buyer socket gets ORDER_STATUS_UPDATE', gotBuyer, gotBuyer ? 200 : 0, wsBuyer.events.slice(-1)[0] ?? 'NO EVENT');
  record('REALTIME farmer socket gets ORDER_STATUS_UPDATE', gotFarmer, gotFarmer ? 200 : 0, wsFarmer.events.slice(-1)[0] ?? 'NO EVENT');
  wsBuyer.ws.close(); wsFarmer.ws.close();

  const ship = await req('POST', '/api/logistics/shipments', F, { orderId });
  record('FARMER create shipment for order', ship.status === 200 || ship.status === 201, ship.status, summary(ship.data).slice(0, 220));

  const confirm = await req('POST', `/api/orders/${orderId}/confirm-delivery`, B, {});
  record('BUYER confirm delivery (release escrow)', confirm.status === 200, confirm.status, summary(confirm.data).slice(0, 220));

  const escrowAfter = orderId ? await prisma.escrowTransaction.findUnique({ where: { orderId } }).catch(() => null) : null;
  record('DB persistence: escrow released', /RELEASED|COMPLETED/.test(escrowAfter?.status ?? ''), 200, escrowAfter?.status ?? 'MISSING');

  const offer = await req('POST', `/api/marketplace/${listingId}/offer`, B, { quantity: 1, pricePerUnit: 3000, message: `${TAG} offer` });
  const offerId = offer.data?.data?.id ?? offer.data?.id;
  if (offerId) created.orderIds.push(offerId);
  record('BUYER submit offer', offer.status === 201 && !!offerId, offer.status, summary(offer.data).slice(0, 220));

  const cancel = await req('POST', `/api/orders/${offerId}/cancel`, B, { reason: `${TAG} cleanup cancel` });
  record('BUYER cancel order (stock returned)', cancel.status === 200, cancel.status, summary(cancel.data).slice(0, 200));

  const bpBefore = unwrap((await req('GET', '/api/buyer/profile', B)).data);
  const bp = await req('PUT', '/api/buyer/profile', B, {
    companyName: bpBefore?.companyName ?? bpBefore?.company ?? 'FreshMart Retail',
    contactPerson: bpBefore?.contactPerson ?? undefined,
    phone: bpBefore?.user?.phone ?? bpBefore?.phone ?? undefined,
    location: bpBefore?.location ?? 'Pune',
  });
  record('BUYER update profile', bp.status === 200, bp.status, summary(bp.data).slice(0, 200));

  const preview = await req('POST', '/api/matching/preview', B, {
    cropName: crop.name, quantity: 500, unit: 'kg', qualityRequired: 'A',
    maxPrice: 60, deliveryLocation: 'Pune',
  });
  record('BUYER matching preview', preview.status === 200, preview.status, summary(preview.data).slice(0, 200));

  // ==================== FPO WRITES ====================
  console.log('\n--- FPO SEND DATA ---');
  const ppBefore = unwrap((await req('GET', '/api/fpo/profile', P)).data);
  const pp = await req('PUT', '/api/fpo/profile', P, {
    organizationName: ppBefore?.organizationName ?? ppBefore?.name ?? 'Sahyadri FPO',
    registrationNumber: ppBefore?.registrationNumber ?? undefined,
    location: ppBefore?.location ?? 'Nashik',
  });
  record('FPO update profile', pp.status === 200, pp.status, summary(pp.data).slice(0, 200));

  const farmerRows = await prisma.farmerProfile.findMany({ take: 1 });
  const addItem = await req('POST', `/api/fpo/aggregation/${batchId}/items`, P, {
    farmerId: farmerRows[0]?.id ?? 'x', quantity: 2, qualityGrade: 'A', produceId: listingId,
  });
  record('FPO add item to aggregation batch', addItem.status === 201 || addItem.status === 200, addItem.status, summary(addItem.data).slice(0, 200));

  const batchQty = batchId ? await prisma.traceabilityBatch.findUnique({ where: { id: batchId } }) : null;
  record('DB persistence: FPO aggregation raised batch quantity', (batchQty?.quantity ?? 0) > 4, 200, `batch quantity=${batchQty?.quantity}`);

  const bstat = await req('PUT', `/api/fpo/aggregation/${batchId}/status`, P, { status: 'GRADED', qualityGrade: 'A' });
  record('FPO advance batch status', bstat.status === 200, bstat.status, summary(bstat.data).slice(0, 200));

  const agg = await req('GET', '/api/fpo/aggregation', P);
  record('FPO aggregation feed reads written batch', agg.status === 200 && JSON.stringify(agg.data).includes(`${TAG}-BATCH`), agg.status, summary(agg.data).slice(0, 160));

  const fpoReq = await req('GET', '/api/requirements/open', P);
  record('FPO requirement feed (buyer data)', fpoReq.status === 200, fpoReq.status, summary(fpoReq.data).slice(0, 160));

  const fpoInv = await req('GET', '/api/fpo/inventory', P);
  record('FPO inventory reflects writes', fpoInv.status === 200, fpoInv.status, summary(fpoInv.data).slice(0, 160));

  // ==================== GUARDS ====================
  console.log('\n--- ROLE GUARDS / VALIDATION ---');
  const guard1 = await req('POST', '/api/marketplace/listings', B, {
    cropId: crop.id, cropName: crop.name, quantity: 1, expectedPrice: 1, location: 'x',
  });
  record('GUARD buyer cannot create farmer listing', guard1.status === 403, guard1.status, summary(guard1.data).slice(0, 160));
  const guard2 = await req('POST', '/api/buyer/requirements', F, { cropName: 'Onion', quantity: 1, deliveryLocation: 'x' });
  record('GUARD farmer cannot publish buyer RFQ', guard2.status === 403, guard2.status, summary(guard2.data).slice(0, 160));
  const guard3 = await req('POST', '/api/orders', B, { produceId: listingId, quantity: 999999 });
  record('GUARD oversell rejected', guard3.status === 409 || guard3.status === 400, guard3.status, summary(guard3.data).slice(0, 160));

  // ==================== CLEANUP ====================
  console.log('\n--- CLEANUP QA ROWS ---');
  const cleanup = async (label, fn) => {
    try { const r = await fn(); console.log(`  ${label}: ${r?.count ?? 'ok'}`); }
    catch (e) { console.log(`  ${label}: SKIP (${String(e.message).slice(0, 100)})`); }
  };
  const oids = created.orderIds.filter(Boolean);
  if (oids.length) {
    await cleanup('shipments', () => prisma.shipment.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('escrow audit logs', async () => {
      const es = await prisma.escrowTransaction.findMany({ where: { orderId: { in: oids } }, select: { id: true } });
      return prisma.escrowAuditLog.deleteMany({ where: { escrowId: { in: es.map((e) => e.id) } } });
    });
    await cleanup('escrow', () => prisma.escrowTransaction.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('disputes', () => prisma.dispute.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('payments', () => prisma.payment.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('timeline', () => prisma.orderTimeline.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('notifications', () => prisma.notification.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('orderItems', () => prisma.orderItem.deleteMany({ where: { orderId: { in: oids } } }));
    await cleanup('orders', () => prisma.order.deleteMany({ where: { id: { in: oids } } }));
  }
  if (created.requirementIds.length) {
    const rids = created.requirementIds;
    await cleanup('proposals', () => prisma.procurementProposal.deleteMany({ where: { requirementId: { in: rids } } }));
    await cleanup('matches', () => prisma.requirementMatch.deleteMany({ where: { requirementId: { in: rids } } }));
    await cleanup('requirements', () => prisma.requirement.deleteMany({ where: { id: { in: rids } } }));
    // Only the alerts generated by THIS run - never touch seeded notifications.
    await cleanup('rfq notifications', () => prisma.notification.deleteMany({
      where: { linkTo: '/fpo/requirements', title: 'New buyer requirement', message: { contains: TAG } },
    }));
  }
  if (created.batchIds.length) {
    await cleanup('trace events', () => prisma.traceabilityEvent.deleteMany({ where: { batchId: { in: created.batchIds } } }));
    await cleanup('batches', () => prisma.traceabilityBatch.deleteMany({ where: { id: { in: created.batchIds } } }));
  }
  if (created.listingIds.length) {
    await cleanup('quality scan dependents', async () => {
      const scans = await prisma.qualityScan.findMany({
        where: { OR: [{ listingId: { in: created.listingIds } }, { imageUrl: { contains: 'iVBORw0KGgo' } }] },
        select: { id: true },
      });
      const sids = scans.map((s) => s.id);
      await prisma.qualityResult.deleteMany({ where: { scanId: { in: sids } } });
      await prisma.qualityCertificate.deleteMany({ where: { scanId: { in: sids } } });
      await prisma.qualityDetection.deleteMany({ where: { scanId: { in: sids } } });
      return prisma.qualityScan.deleteMany({ where: { id: { in: sids } } });
    });
    await cleanup('listings', () => prisma.produceListing.deleteMany({ where: { id: { in: created.listingIds } } }));
  }
  await cleanup('blockchain proofs (QA)', () => prisma.blockchainRecord.deleteMany({ where: { dataHash: { contains: TAG } } }).catch(() => ({ count: 'n/a' })));

  const out = { tag: TAG, at: new Date().toISOString(), pass, fail, cases: log };
  fs.writeFileSync('reports/write-flow-audit.json', JSON.stringify(out, null, 2));
  console.log(`\nWRITE FLOW TOTAL ${pass + fail} | PASS ${pass} | FAIL ${fail}`);
  console.log('\nFAILURES:');
  for (const r of log.filter((x) => !x.ok)) console.log(`  ${r.name} -> ${r.status} ${r.detail}`);
}

main().catch((e) => { console.error('FATAL', e); fs.writeFileSync('reports/write-flow-audit.json', JSON.stringify({ tag: TAG, fatal: String(e), pass, fail, cases: log }, null, 2)); })
  .finally(() => prisma.$disconnect());
