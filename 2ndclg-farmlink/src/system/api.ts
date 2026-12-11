import { db, emit, nextId, subscribe, DEMO_USERS } from './store';
import { sellerUserIdFor } from './session';
import type {
  ProduceListing, Order, OrderStatus, Payment, AggregationBatch, Inventory,
  Shipment, TraceabilityBatch, TraceabilityEvent, AppNotification, Role, MatchResult,
  OrderItem, Review, GovernmentScheme, MarketPrice, AIRecommendation, FarmerProfile, Farm,
  ProduceListing as ProduceListingT, Crop, User, Message,
} from './types';
import { predictDemand, predictPrice, assessQuality, matchSuppliers } from './ai';

// ============================================================================
// REST-shaped service layer. Every function returns the shape your future
// Spring Boot controller will return. Replace the bodies with `fetch` calls to
// /api/* without touching the UI.
// ============================================================================

export interface ApiResponse<T> { success: boolean; data?: T; message?: string; errorCode?: string; timestamp: string; }
const ok = <T,>(data: T, message?: string): ApiResponse<T> => ({ success: true, data, message, timestamp: new Date().toISOString() });
const err = (message: string, code: string): ApiResponse<never> => ({ success: false, message, errorCode: code, timestamp: new Date().toISOString() });
const net = (ms = 180) => new Promise((r) => setTimeout(r, ms));

// ---------------------- AUTH ----------------------
export interface RegisterInput { name: string; email: string; phone: string; password: string; role: Role; village?: string; district?: string; state?: string; fpoName?: string; businessName?: string; }

export async function register(input: RegisterInput) {
  await net();
  if (db.users.find((u) => u.email === input.email)) return err('Email already registered', 'EMAIL_TAKEN');
  const user: User = { id: nextId('U'), name: input.name, email: input.email, phone: input.phone, role: input.role, status: 'PENDING', createdAt: new Date().toISOString().slice(0, 10) };
  db.users.push(user);
  if (input.role === 'FARMER') {
    const f: FarmerProfile = { id: nextId('F'), userId: user.id, code: user.id, village: input.village ?? '', district: input.district ?? '', state: input.state ?? '', verificationStatus: 'PENDING' };
    db.farmers.push(f);
    db.farms.push({ id: nextId('FARM'), farmerId: f.id, location: input.village ?? '', latitude: 0, longitude: 0, landArea: 0, soilType: '', irrigationType: '' });
  } else if (input.role === 'FPO') {
    db.fpos.push({ id: nextId('FPO'), userId: user.id, name: input.fpoName ?? input.name, code: user.id, location: input.state ?? '', state: input.state ?? '' });
  }
  return ok(user, 'Registered (PENDING verification)');
}

export async function login(role: Role, _email: string) {
  await net(220);
  const u = DEMO_USERS[role as keyof typeof DEMO_USERS] as User | undefined;
  if (!u) return err('User not found', 'NOT_FOUND');
  return ok(u, 'Logged in (demo)');
}

// ---------------------- FARMER PROFILE / FARM ----------------------
export async function getMyProfile(userId: string) { await net(0); return ok(db.farmers.find((f) => f.userId === userId)); }
export async function getMyFarm(farmerId: string) { await net(0); return ok(db.farms.find((f) => f.farmerId === farmerId)); }
export async function updateFarm(farmId: string, patch: Partial<Farm>) {
  await net(); const f = db.farms.find((x) => x.id === farmId); if (f) Object.assign(f, patch); return ok(f);
}

// ---------------------- PRODUCE / MARKETPLACE ----------------------
export interface AddProduceInput { farmerId: string; sellerType: 'FARMER' | 'FPO'; sellerName: string; cropId: string; cropName: string; quantity: number; expectedPrice: number; location: string; harvestDate: string; images: string[]; fpoId?: string; }

export async function addProduce(input: AddProduceInput) {
  await net();
  if (input.quantity <= 0) return err('Invalid quantity', 'VALIDATION');
  const id = nextId('PL');
  const listing: ProduceListing = { id, farmerId: input.farmerId, fpoId: input.fpoId, cropId: input.cropId, cropName: input.cropName, quantity: input.quantity, availableQuantity: input.quantity, unit: 'KG', expectedPrice: input.expectedPrice, location: input.location, harvestDate: input.harvestDate, qualityGrade: 'B', qualityScore: 0, status: 'ACTIVE', images: input.images, createdAt: new Date().toISOString().slice(0, 10), sellerType: input.sellerType, sellerName: input.sellerName };
  db.produce.push(listing);

  // Pipeline: quality (CV) -> demand forecast -> price prediction -> AI recommendation
  if (input.images[0]) {
    const q = await assessQuality(input.images[0]);
    listing.qualityScore = q.qualityScore ?? 85; listing.qualityGrade = q.grade;
    db.quality.push({ ...q, produceId: id });
  } else { listing.qualityScore = 85; listing.qualityGrade = 'B'; }
  const demand = await predictDemand(input.cropName, input.location.split(',')[0]);
  const price = await predictPrice(input.cropName, input.location.split(',')[0]);

  const rec: AIRecommendation = {
    id: nextId('REC'), targetUserId: 'U-' + input.farmerId.toUpperCase(), targetRole: 'FARMER',
    type: 'LIST_NOW', crop: input.cropName, region: input.location,
    message: `${input.cropName} demand expected to increase ${demand.percentageChange}% over next 14 days. Fair price ~₹${price.predictedFairPrice}/Qtl. Consider listing within 7 days.`,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  db.aiRecommendations.push(rec);
  pushNotification({ userId: rec.targetUserId, role: 'FARMER', type: 'QUALITY_DONE', message: `${input.cropName} listing live. AI quality: Grade ${listing.qualityGrade} (${listing.qualityScore}).` });
  return ok(listing);
}

export async function updateProduce(id: string, patch: Partial<ProduceListing>) {
  await net(); const p = db.produce.find((x) => x.id === id); if (p) Object.assign(p, patch); return ok(p);
}
export async function deleteProduce(id: string) {
  await net();
  const i = db.produce.findIndex((x) => x.id === id);
  if (i < 0) return err('Not found', 'NOT_FOUND');
  if (db.orders.some((o) => o.items.some((it) => it.produceId === id) && !['DELIVERED', 'CANCELLED'].includes(o.status))) return err('Cannot delete: active orders exist', 'HAS_ORDERS');
  db.produce.splice(i, 1);
  return ok({ id }, 'Deleted');
}
export function getMarketplace(filters?: { crop?: string; location?: string; quality?: string; minQty?: number; maxPrice?: number; verifiedOnly?: boolean; }) {
  let rows = db.produce.filter((p) => p.status === 'ACTIVE' && p.availableQuantity > 0);
  if (filters?.crop) rows = rows.filter((p) => p.cropName.toLowerCase().includes(filters.crop!.toLowerCase()));
  if (filters?.location) rows = rows.filter((p) => p.location.toLowerCase().includes(filters.location!.toLowerCase()));
  if (filters?.quality) rows = rows.filter((p) => p.qualityGrade === filters.quality);
  if (filters?.minQty) rows = rows.filter((p) => p.availableQuantity >= filters.minQty!);
  if (filters?.maxPrice) rows = rows.filter((p) => p.expectedPrice <= filters.maxPrice!);
  if (filters?.verifiedOnly) rows = rows.filter((p) => p.sellerType === 'FPO' || (db.farmers.find((f) => f.id === p.farmerId)?.verificationStatus === 'VERIFIED'));
  return ok(rows);
}
export function getProduceByFarmer(farmerId: string) { return ok(db.produce.filter((p) => p.farmerId === farmerId)); }

// ---------------------- ORDERS (state machine) ----------------------
export interface PlaceOrderInput { buyerId: string; produceId: string; quantity: number; deliveryLocation: string; }

export async function placeOrder(input: PlaceOrderInput) {
  await net();
  const listing = db.produce.find((p) => p.id === input.produceId);
  if (!listing) return err('Listing not found', 'NOT_FOUND');
  if (listing.status !== 'ACTIVE' && listing.status !== 'RESERVED') return err('Listing not available', 'UNAVAILABLE');
  if (listing.availableQuantity < input.quantity) return err('Insufficient quantity', 'INSUFFICIENT_INVENTORY');
  // Reserve
  listing.availableQuantity -= input.quantity;
  if (listing.availableQuantity === 0) listing.status = 'SOLD_OUT'; else listing.status = 'RESERVED';

  const orderId = nextId('ORD');
  const subtotal = listing.expectedPrice * input.quantity;
  const order: Order = { id: orderId, buyerId: input.buyerId, sellerId: listing.farmerId, sellerType: listing.sellerType, status: 'PENDING', totalAmount: subtotal, deliveryLocation: input.deliveryLocation, createdAt: new Date().toISOString().slice(0, 10), items: [{ id: nextId('OI'), orderId, produceId: listing.id, quantity: input.quantity, price: listing.expectedPrice, subtotal }] };
  db.orders.push(order);
  db.orderHistory.push({ id: nextId('OSH'), orderId, status: 'PENDING', timestamp: new Date().toISOString(), note: 'Order placed by buyer' });
  db.payments.push({ id: nextId('PAY'), orderId, buyerId: input.buyerId, sellerId: listing.farmerId, amount: subtotal, transactionId: 'TXN' + orderId.slice(-8), status: 'PENDING', method: 'Escrow' });

  // Notify whoever actually owns the listing. This was hardcoded to a single
  // farmer/FPO, so other sellers never learned about orders placed on their
  // stock.
  const sellerUserId = sellerUserIdFor(listing);
  if (sellerUserId) {
    pushNotification({ userId: sellerUserId, role: listing.sellerType, type: 'NEW_ORDER', message: `New order ${orderId}: ${input.quantity} KG ${listing.cropName} (₹${subtotal.toLocaleString()}).` });
  }
  return ok(order);
}

export async function setOrderStatus(orderId: string, status: OrderStatus, note?: string) {
  await net();
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) return err('Order not found', 'NOT_FOUND');
  const valid: Record<OrderStatus, OrderStatus[]> = {
    PENDING: ['ACCEPTED', 'CONFIRMED', 'CANCELLED'],
    PENDING_PAYMENT: ['ESCROW_FUNDED', 'PAYMENT_PROCESSING', 'CANCELLED'],
    PAYMENT_PROCESSING: ['ESCROW_FUNDED', 'CANCELLED'],
    ESCROW_FUNDED: ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'CANCELLED'],
    ACCEPTED: ['CONFIRMED', 'PROCESSING', 'CANCELLED'],
    // Sellers may dispatch straight from confirmed/processing (packing happens
    // off-platform), so SHIPPED is reachable without passing through every step.
    CONFIRMED: ['PROCESSING', 'QUALITY_VERIFIED', 'PREPARING', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED'],
    QUALITY_VERIFIED: ['PREPARING', 'PROCESSING', 'CANCELLED'],
    PREPARING: ['PROCESSING', 'READY_FOR_DISPATCH', 'PACKED', 'SHIPPED', 'CANCELLED'],
    PROCESSING: ['READY_FOR_PICKUP', 'READY_FOR_DISPATCH', 'PACKED', 'SHIPPED', 'CANCELLED'],
    PICKUP_SCHEDULED: ['SHIPPED', 'CANCELLED'],
    READY_FOR_DISPATCH: ['SHIPPED', 'CANCELLED'],
    READY_FOR_PICKUP: ['SHIPPED', 'CANCELLED'],
    PACKED: ['SHIPPED', 'CANCELLED'],
    SHIPPED: ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'],
    IN_TRANSIT: ['OUT_FOR_DELIVERY', 'DELIVERED'],
    OUT_FOR_DELIVERY: ['DELIVERED'],
    DELIVERED: ['BUYER_CONFIRMATION', 'COMPLETED'],
    BUYER_CONFIRMATION: ['PAYMENT_RELEASED', 'COMPLETED'],
    PAYMENT_RELEASED: ['COMPLETED'],
    COMPLETED: [],
    DISPUTED: ['UNDER_REVIEW', 'RESOLVED', 'CANCELLED', 'REFUNDED'],
    UNDER_REVIEW: ['RESOLVED', 'DISPUTED'],
    RESOLVED: ['COMPLETED', 'CANCELLED'],
    CANCELLED: [],
    REFUNDED: [],
  };
  if (!valid[order.status].includes(status)) return err(`Cannot move ${order.status} → ${status}`, 'INVALID_TRANSITION');
  order.status = status;
  db.orderHistory.push({ id: nextId('OSH'), orderId, status, timestamp: new Date().toISOString(), note: note ?? `Status → ${status}` });

  if (status === 'ACCEPTED') createShipmentAndTraceability(order);
  if (status === 'SHIPPED') { const s = db.shipments.find((x) => x.orderId === orderId); if (s) s.status = 'IN_TRANSIT'; addTrace(orderId, 'IN_TRANSIT', s?.pickupLocation ?? '', 'In transit'); pushNotification({ userId: order.buyerId, role: 'BUYER', type: 'ORDER_SHIPPED', message: `Order ${orderId} dispatched.` }); }
  if (status === 'DELIVERED' || status === 'COMPLETED') { finalizeDelivery(order); }
  if (status === 'CANCELLED') { releaseReservation(order); pushNotification({ userId: order.buyerId, role: 'BUYER', type: 'ORDER_ACCEPTED', message: `Order ${orderId} was cancelled.` }); }
  return ok(order);
}

function createShipmentAndTraceability(order: Order) {
  const listing = db.produce.find((p) => p.id === order.items[0].produceId);
  const tb: TraceabilityBatch = { id: nextId('TB'), batchCode: `KNX-TMT-2026-${String(1000 + db.traceBatches.length).padStart(5, '0')}`, produceId: listing?.id ?? '', farmerId: listing?.farmerId ?? '', fpoId: listing?.fpoId, orderId: order.id, harvestDate: listing?.harvestDate ?? '', origin: listing?.location ?? '', destination: order.deliveryLocation };
  db.traceBatches.push(tb);
  addTrace(tb.id, 'ORDERED', tb.origin, 'Order accepted, batch created');
  db.shipments.push({ id: nextId('SHP'), orderId: order.id, pickupLocation: tb.origin, deliveryLocation: order.deliveryLocation, status: 'PICKUP_SCHEDULED', estimatedDelivery: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) });
  pushNotification({ userId: order.buyerId, role: 'BUYER', type: 'ORDER_ACCEPTED', message: `Order ${order.id} accepted. Batch ${tb.batchCode} created.` });
}
function addTrace(batchIdOrOrderId: string, eventType: TraceabilityEvent['eventType'], location: string, description: string) {
  let batch = db.traceBatches.find((b) => b.id === batchIdOrOrderId || b.orderId === batchIdOrOrderId);
  if (!batch) batch = db.traceBatches.find((b) => b.orderId === batchIdOrOrderId);
  if (!batch) return;
  db.traceEvents.push({ id: nextId('TE'), batchId: batch.id, eventType, location, timestamp: new Date().toISOString(), description });
}
function finalizeDelivery(order: Order) {
  const s = db.shipments.find((x) => x.orderId === order.id); if (s) { s.status = 'DELIVERED'; s.actualDelivery = new Date().toISOString().slice(0, 10); }
  const p = db.payments.find((x) => x.orderId === order.id); if (p) { p.status = 'PAID'; p.paidAt = new Date().toISOString(); }
  const listing = db.produce.find((p) => p.id === order.items[0].produceId);
  if (listing?.fpoId) { const inv = db.inventory.find((i) => i.fpoId === listing.fpoId && i.cropId === listing.cropId); if (inv) { inv.available = Math.max(0, inv.available - order.items[0].quantity); inv.sold += order.items[0].quantity; } }
  addTrace(order.id, 'DELIVERED', s?.deliveryLocation ?? '', 'Delivered to buyer');
  pushNotification({ userId: order.buyerId, role: 'BUYER', type: 'ORDER_DELIVERED', message: `Order ${order.id} delivered.` });
  pushNotification({ userId: 'U-' + order.sellerId.toUpperCase(), role: order.sellerType, type: 'PAYMENT_RECEIVED', message: `Payment received for ${order.id}.` });
}
function releaseReservation(order: Order) {
  const listing = db.produce.find((p) => p.id === order.items[0].produceId); if (!listing) return;
  listing.availableQuantity = Math.min(listing.quantity, listing.availableQuantity + order.items[0].quantity);
  if (listing.availableQuantity > 0) listing.status = 'ACTIVE';
  const pay = db.payments.find((p) => p.orderId === order.id); if (pay && pay.status === 'PENDING') pay.status = 'REFUNDED';
}

export function getOrdersForSeller(sellerId: string) { return ok(db.orders.filter((o) => o.sellerId === sellerId)); }
export function getOrdersForBuyer(buyerId: string) { return ok(db.orders.filter((o) => o.buyerId === buyerId)); }
export function getOrder(orderId: string) { return ok(db.orders.find((o) => o.id === orderId)); }
export function getShipment(orderId: string) { return ok(db.shipments.find((s) => s.orderId === orderId)); }
export function getOrderHistory(orderId: string) { return ok(db.orderHistory.filter((h) => h.orderId === orderId)); }

// ---------------------- FPO AGGREGATION + INVENTORY ----------------------
export interface AggregationInput { fpoId: string; cropId: string; cropName: string; items: { farmerId: string; produceId: string; quantity: number; qualityGrade: string }[]; }
export async function createAggregation(input: AggregationInput) {
  await net();
  const total = input.items.reduce((s, i) => s + i.quantity, 0);
  if (!total) return err('No items selected', 'EMPTY_BATCH');
  const batch: AggregationBatch = { id: nextId('AGG'), fpoId: input.fpoId, cropId: input.cropId, cropName: input.cropName, totalQuantity: total, qualityGrade: 'A', status: 'LISTED', createdAt: new Date().toISOString().slice(0, 10) };
  db.aggregationBatches.push(batch);
  input.items.forEach((it) => {
    db.aggregationItems.push({ id: nextId('AGI'), batchId: batch.id, farmerId: it.farmerId, produceId: it.produceId, quantity: it.quantity, qualityGrade: it.qualityGrade });
    const p = db.produce.find((x) => x.id === it.produceId);
    if (p) { const take = Math.min(p.availableQuantity, it.quantity); p.availableQuantity -= take; if (p.availableQuantity === 0) p.status = 'SOLD_OUT'; }
  });
  // auto-create a FPO bulk listing (Grade A)
  const fpo = db.fpos.find((f) => f.id === input.fpoId);
  const bulkListing: ProduceListing = { id: nextId('PL'), farmerId: input.fpoId, fpoId: input.fpoId, cropId: input.cropId, cropName: input.cropName, quantity: total, availableQuantity: total, unit: 'KG', expectedPrice: 2800, location: fpo?.location ?? '', harvestDate: new Date().toISOString().slice(0, 10), qualityGrade: 'A', qualityScore: 92, status: 'ACTIVE', images: ['https://images.unsplash.com/photo-1574943320219-553eb213f72d?auto=format&fit=crop&w=600&q=80'], createdAt: new Date().toISOString().slice(0, 10), sellerType: 'FPO', sellerName: fpo?.name ?? 'FPO' };
  db.produce.push(bulkListing);
  let inv = db.inventory.find((i) => i.fpoId === input.fpoId && i.cropId === input.cropId);
  if (!inv) inv = { fpoId: input.fpoId, cropId: input.cropId, cropName: input.cropName, available: 0, reserved: 0, sold: 0, damaged: 0 } as Inventory, db.inventory.push(inv as Inventory);
  inv.available += total;
  pushNotification({ userId: 'U-FPO01', role: 'FPO', type: 'INVENTORY_LOW', message: `New batch ${batch.id} (${total} KG ${input.cropName}) created & listed.` });
  return ok(batch);
}
export function getInventory(fpoId: string) { return ok(db.inventory.filter((i) => i.fpoId === fpoId)); }
export function getFpoFarmers(fpoId: string) {
  const fids = db.fpoFarmers.filter((x) => x.fpoId === fpoId).map((x) => x.farmerId);
  const farmers = fids.map((id) => db.farmers.find((f) => f.id === id)!).filter(Boolean);
  return ok(farmers);
}
export function getFpoAggregations(fpoId: string) { return ok(db.aggregationBatches.filter((b) => b.fpoId === fpoId)); }
export function getFpoAggregationItems(batchId: string) { return ok(db.aggregationItems.filter((i) => i.batchId === batchId)); }

// ---------------------- TRACEABILITY ----------------------
export function getTraceBatch(code: string) {
  const tb = db.traceBatches.find((t) => t.batchCode === code || t.id === code);
  if (!tb) return err('Batch not found', 'NOT_FOUND');
  return ok({ batch: tb, events: db.traceEvents.filter((e) => e.batchId === tb.id) });
}
export function getTraceForOrder(orderId: string) {
  const tb = db.traceBatches.find((t) => t.orderId === orderId); if (!tb) return ok(null);
  return ok({ batch: tb, events: db.traceEvents.filter((e) => e.batchId === tb.id) });
}

// ---------------------- PAYMENTS ----------------------
export function getPaymentsForUser(userId: string) { return ok(db.payments.filter((p) => p.buyerId === userId || p.sellerId === userId)); }
export async function payOrder(orderId: string) {
  await net();
  const p = db.payments.find((x) => x.orderId === orderId); if (!p) return err('Payment not found', 'NOT_FOUND');
  p.status = 'PAID'; p.paidAt = new Date().toISOString();
  return ok(p, 'Payment successful (simulated)');
}

// ---------------------- NOTIFICATIONS ----------------------
function pushNotification(n: { userId: string; role: Role; type: AppNotification['type']; message: string }) {
  db.notifications.push({ id: nextId('N'), ...n, read: false, createdAt: new Date().toISOString().slice(0, 10) });
}
export function getNotifications(userId: string) { return ok(db.notifications.filter((n) => n.userId === userId)); }
export async function markRead(id: string) { const n = db.notifications.find((x) => x.id === id); if (n) n.read = true; return ok(n); }

// ---------------------- REVIEWS ----------------------
export interface AddReviewInput { orderId: string; fromUserId: string; toUserId: string; toRole: 'FARMER' | 'FPO' | 'BUYER'; category: Review['category']; rating: number; comment: string; }
export async function addReview(input: AddReviewInput) {
  await net();
  const order = db.orders.find((o) => o.id === input.orderId); if (!order) return err('Order not found', 'NOT_FOUND');
  if (order.status !== 'DELIVERED') return err('Reviews allowed only after delivery', 'NOT_DELIVERED');
  const r: Review = { id: nextId('RV'), orderId: input.orderId, fromUserId: input.fromUserId, toUserId: input.toUserId, toRole: input.toRole, category: input.category, rating: Math.max(1, Math.min(5, input.rating)), comment: input.comment, createdAt: new Date().toISOString().slice(0, 10) };
  db.reviews.push(r);
  return ok(r);
}
export function getReviewsFor(userId: string) { return ok(db.reviews.filter((r) => r.toUserId === userId)); }
export function averageRating(userId: string) {
  const rs = db.reviews.filter((r) => r.toUserId === userId);
  if (!rs.length) return 0;
  return Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10;
}

// ---------------------- GOVERNMENT SCHEMES ----------------------
export function getSchemes(filters?: { role?: 'FARMER' | 'FPO' | 'BUYER' | 'STATE' | 'CROP'; state?: string; crop?: string; }) {
  let rows = [...db.governmentSchemes];
  if (filters?.role) rows = rows.filter((s) => s.targetRole === filters.role);
  if (filters?.state && filters.state !== 'All') rows = rows.filter((s) => s.state === 'All' || s.state === filters.state);
  if (filters?.crop && filters.crop !== 'All') rows = rows.filter((s) => s.crop === 'All' || s.crop === filters.crop);
  return ok(rows);
}

// ---------------------- MARKET PRICES ----------------------
export function getMarketPrices(crop?: string) { let rows = [...db.marketPrices]; if (crop) rows = rows.filter((m) => m.crop === crop); return ok(rows); }

// ---------------------- AI RECOMMENDATIONS ----------------------
export function getRecommendationsFor(userId: string) { return ok(db.aiRecommendations.filter((r) => r.targetUserId === userId)); }

// ---------------------- ANALYTICS (real aggregations) ----------------------
export function farmerAnalytics(farmerId: string) {
  const produce = db.produce.filter((p) => p.farmerId === farmerId);
  const orders = db.orders.filter((o) => o.sellerId === farmerId);
  const revenue = orders.filter((o) => o.status === 'DELIVERED').reduce((s, o) => s + o.totalAmount, 0);
  const avg = produce.length ? Math.round(produce.reduce((s, p) => s + p.expectedPrice, 0) / produce.length) : 0;
  return ok({ produceListed: produce.length, activeOrders: orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length, revenue, avgPrice: avg, production: produce.reduce((s, p) => s + p.quantity, 0) });
}
export function fpoAnalytics(fpoId: string) {
  const farmers = db.fpoFarmers.filter((x) => x.fpoId === fpoId).length;
  const production = db.produce.filter((p) => p.fpoId === fpoId).reduce((s, p) => s + p.quantity, 0);
  const inv = db.inventory.filter((i) => i.fpoId === fpoId);
  const revenue = db.orders.filter((o) => o.sellerId === fpoId && o.status === 'DELIVERED').reduce((s, o) => s + o.totalAmount, 0);
  return ok({ totalFarmers: farmers, production, inventory: inv.reduce((s, i) => s + i.available, 0), revenue, cropBreakdown: inv });
}
export function buyerAnalytics(buyerId: string) {
  const orders = db.orders.filter((o) => o.buyerId === buyerId);
  return ok({ activeOrders: orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length, monthly: orders.reduce((s, o) => s + o.totalAmount, 0), savedSuppliers: new Set(orders.map((o) => o.sellerId)).size, totalSpend: orders.reduce((s, o) => s + o.totalAmount, 0) });
}

// ---------------------- AI ASSISTANT (rule-based, clearly simulated) ----------------------
export interface AssistantMessage { role: 'user' | 'ai'; text: string; timestamp: string; }
export async function assistant(userId: string, role: Role, question: string): Promise<ApiResponse<AssistantMessage>> {
  await net(700);
  const q = question.toLowerCase();
  let answer = '';
  if (role === 'FARMER') {
    // Scope to the asking farmer, not a hardcoded demo id.
    const farmerId = db.farmers.find((f) => f.userId === userId)?.id ?? '';
    const produce = db.produce.filter((p) => p.sellerType === 'FARMER' && p.farmerId === farmerId);
    const orders = db.orders.filter((o) => o.sellerType === 'FARMER' && o.sellerId === farmerId);
    if (q.includes('sell') || q.includes('tomato')) {
      const p = produce.find((x) => x.cropName === 'Tomato');
      const price = p ? p.expectedPrice : 2700;
      const rec = db.aiRecommendations.find((r) => r.targetUserId === userId);
      answer = `Based on current listings and predicted price movement (Fair ~₹${price + 130}/Qtl), waiting 5–7 days may provide a better opportunity. ${rec?.message ?? ''}`;
    } else if (q.includes('price')) answer = 'Current Fair Prices (simulated): Tomato ₹2,780, Onion ₹1,950, Pomegranate ₹4,400. 87% confidence.';
    else if (q.includes('demand')) answer = 'Tomato demand ↑ 19% in Nashik over next 14 days (simulated AI).';
    else if (q.includes('order')) answer = `You have ${orders.filter((o) => o.status === 'PENDING').length} pending order(s). Visit Orders to accept/reject.`;
    else answer = `You have ${produce.length} produce listing(s) and ${orders.length} order(s). Ask about selling, price, demand, or orders.`;
  } else if (role === 'BUYER') {
    const market = db.produce.filter((p) => p.status === 'ACTIVE' && p.availableQuantity > 0);
    if (q.includes('match') || q.includes('recommend')) {
      const ms = await matchSuppliers('Tomato', 5000, 'A', 'Pune', [2700, 2900]);
      answer = `Top matches: ${ms.slice(0, 3).map((m) => `${m.supplierName} (${m.score}%)`).join(', ')}.`;
    } else if (q.includes('price')) answer = 'Tomato ₹2,650–2,900/Qtl, Onion ₹1,800–1,950, Pomegranate ₹4,000–4,400. Mandi benchmark indices active.';
    else answer = `Marketplace has ${market.length} active listings. Ask about matches, price, or suppliers.`;
  } else if (role === 'FPO') {
    // Scope to the asking FPO, not a hardcoded demo id.
    const fpoId = db.fpos.find((f) => f.userId === userId)?.id ?? '';
    const inv = db.inventory.filter((i) => i.fpoId === fpoId);
    const members = db.fpoFarmers.filter((m) => m.fpoId === fpoId).length;
    answer = `Inventory: ${inv.map((i) => `${i.cropName} ${i.available}KG`).join(', ')} across ${members} member farmers. Procurement AI: Tomato demand ↑18% (sim).`;
  } else answer = 'I can help with produce, orders, AI insights, traceability, and schemes.';
  return ok({ role: 'ai', text: answer, timestamp: new Date().toISOString() });
}

// ---------------------- DEMO-MODE MIRROR OF LIVE API SURFACE ----------------------
// data-service.ts delegates to these in demo mode; they mirror api-client.ts names
// so the two data layers stay contract-compatible.

export async function getDashboard() {
  const listings = db.produce.length;
  const activeOrders = db.orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;
  const revenue = db.payments.filter((p) => p.status === 'PAID').reduce((s, p) => s + p.amount, 0);
  return ok({ stats: { totalListings: listings, activeOrders, revenue }, listings: db.produce.slice(0, 10), orders: db.orders.slice(0, 10) });
}

export function getMarketplaceListings(filters?: { crop?: string; location?: string; quality?: string; minQty?: number; maxPrice?: number; verifiedOnly?: boolean; page?: number; limit?: number; }) {
  const rows = getMarketplace(filters).data ?? [];
  return ok({ listings: rows, total: rows.length, page: 1, totalPages: 1 });
}

export function getMarketplaceListing(id: string) {
  const listing = db.produce.find((p) => p.id === id);
  if (!listing) return err('Listing not found', 'NOT_FOUND');
  return ok(listing);
}

export function getOrders() {
  return ok(db.orders);
}

export async function updateOrderStatus(id: string, status: OrderStatus, note?: string) {
  return setOrderStatus(id, status, note);
}

export function getPayments() {
  return ok(db.payments);
}

export function getProduce() {
  return ok(db.produce);
}

export async function scanQuality(data: { imageUrl: string; cropName: string; cropId?: string; listingId?: string }) {
  const q = await assessQuality(data.imageUrl);
  return ok({ id: nextId('QS'), cropName: data.cropName, imageUrl: data.imageUrl, status: 'COMPLETED', ...q });
}

export function getQualityScans() {
  return ok(db.quality);
}

export async function markNotificationRead(id: string) {
  return markRead(id);
}

export async function markAllNotificationsRead() {
  db.notifications.forEach((n) => { n.read = true; });
  return ok({ success: true });
}

export function getMarkets() {
  return ok([]);
}

export function getPriceHistory(_cropId?: string, _marketId?: string, _days?: number) {
  return ok(db.marketPrices.slice(0, 20));
}

export async function getDemandForecast(crop: string) {
  const d: any = await predictDemand(crop, '');
  return ok({ crop, region: '', currentDemand: d?.currentDemand ?? 70, predictedDemand: d?.predictedDemand ?? 75, percentageChange: d?.percentageChange ?? 5, trend: d?.trend ?? 'UP', confidence: d?.confidence ?? 0.8, history: d?.history ?? [] });
}

export async function getPricePrediction(crop: string, currentPrice: number) {
  const p: any = await predictPrice(crop, '');
  return ok({ crop, region: '', currentPrice, predictedFairPrice: p?.predictedFairPrice ?? Math.round(currentPrice * 1.05), minPrice: p?.minPrice ?? Math.round(currentPrice * 0.95), maxPrice: p?.maxPrice ?? Math.round(currentPrice * 1.15), confidence: p?.confidence ?? 0.8 });
}

export function getAIInsights() {
  return ok(db.aiRecommendations);
}

// ---------------------- AI passthrough (and matching) ----------------------
export { predictDemand, predictPrice, assessQuality, matchSuppliers };
export type { MatchResult };
export { subscribe };
// Stub for compatibility — real token is managed by http.ts
export function setAuthToken(_token: string | null) {}
