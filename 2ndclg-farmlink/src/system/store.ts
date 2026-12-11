import Dexie, { type Table } from 'dexie';
import type {
  User, Role, FarmerProfile, Farm, Fpo, FpoFarmer, Crop, ProduceListing,
  ListingStatus, QualityAssessment, Order, OrderStatus, OrderStatusHistory, Payment,
  PaymentStatus, AggregationBatch, AggregationItem, Inventory, Shipment,
  ShipmentStatus, TraceabilityBatch, TraceEvent, TraceabilityEvent,
  AppNotification, NotificationType, AIRecommendation, RecType, Review,
  GovernmentScheme, MarketPrice, Message, EscrowTransaction, EscrowStatus,
  EscrowAuditLog, BlockchainRecord, BlockEntityType, Requirement,
} from './types';
import { photoUrl as registryPhoto } from './cropImages';

// ============================================================================
// REAL persistent database (IndexedDB via Dexie) backing the application.
//
// `db` exposes tables as PersistentArray<T>. Mutations (push/splice) and item
// property writes (followed by emit()) are debounced and flushed to IndexedDB.
// On startup the cache is hydrated from IndexedDB; if empty it is seeded.
// When the Spring Boot REST backend is connected, only the api.ts file needs
// to change — the UI reads from `db` via api functions.
// ============================================================================

class FarmilinkDB extends Dexie {
  users!: Table<User, string>;
  farmers!: Table<FarmerProfile, string>;
  farms!: Table<Farm, string>;
  fpos!: Table<Fpo, string>;
  fpoFarmers!: Table<FpoFarmer, [string, string]>;
  crops!: Table<Crop, string>;
  produce!: Table<ProduceListing, string>;
  quality!: Table<QualityAssessment, string>;
  orders!: Table<Order, string>;
  orderHistory!: Table<OrderStatusHistory, string>;
  payments!: Table<Payment, string>;
  aggregationBatches!: Table<AggregationBatch, string>;
  aggregationItems!: Table<AggregationItem, string>;
  inventory!: Table<Inventory, [string, string]>;
  shipments!: Table<Shipment, string>;
  traceBatches!: Table<TraceabilityBatch, string>;
  traceEvents!: Table<TraceabilityEvent, string>;
  notifications!: Table<AppNotification, string>;
  aiRecommendations!: Table<AIRecommendation, string>;
  reviews!: Table<Review, string>;
  governmentSchemes!: Table<GovernmentScheme, string>;
  marketPrices!: Table<MarketPrice, string>;
  messages!: Table<Message, string>;
  escrows!: Table<EscrowTransaction, string>;
  escrowLogs!: Table<EscrowAuditLog, string>;
  blockchain!: Table<BlockchainRecord, string>;
  requirements!: Table<Requirement, string>;

  constructor() {
    super('FarmilinkDB');
    this.version(1).stores({
      users: 'id, &email, role',
      farmers: 'id, userId, code',
      farms: 'id, farmerId',
      fpos: 'id, userId, code',
      fpoFarmers: '[fpoId+farmerId], fpoId, farmerId',
      crops: 'id, name',
      produce: 'id, farmerId, fpoId, status, cropName',
      quality: 'id, produceId',
      orders: 'id, buyerId, sellerId, status, createdAt',
      orderHistory: 'id, orderId',
      payments: 'id, orderId, buyerId, sellerId, status',
      aggregationBatches: 'id, fpoId, status',
      aggregationItems: 'id, batchId, farmerId',
      inventory: '[fpoId+cropId], fpoId',
      shipments: 'id, orderId, status',
      traceBatches: 'id, &batchCode, orderId',
      traceEvents: 'id, batchId',
      notifications: 'id, userId, read, createdAt',
      aiRecommendations: 'id, targetUserId, targetRole',
      reviews: 'id, orderId, toUserId',
      governmentSchemes: 'id, targetRole, state, crop',
      marketPrices: 'id, crop, region, date',
      messages: 'id, toUserId, fromUserId, read',
    });
    // v2 — escrow payments + blockchain ledger
    this.version(2).stores({
      escrows: 'id, &orderId, buyerId, sellerId, status',
      escrowLogs: 'id, escrowId, createdAt',
      blockchain: 'id, blockNumber, entityType, entityId',
    });
    // v3 — buyer procurement requirements shared by the buyer and FPO sides
    this.version(3).stores({
      requirements: 'id, buyerId, crop, status',
    });
  }
}

const dexie = new FarmilinkDB();

// ---- persistent array: pushes/splices auto-schedule a flush ----
//
// IMPORTANT: every method that *derives* a new array (filter/map/slice/concat/
// flatMap/sort/reverse/...) must return a PLAIN Array, not another PArr.
//
// Array subclasses propagate their species, so `db.orders.filter(...)` used to
// hand back a PArr. Any later `.push()` on that derived array then fired
// afterChange() → emit() → SystemProvider setVersion → re-render → the same
// derived array was rebuilt and pushed to again: an infinite render loop that
// crashed the browser tab (it took out every /buyer/* route, because
// buyerLive.ts derives `activity` from db.orderHistory and then pushes onto it).
//
// Mutation hooks therefore only apply to the real table instances, which are
// exactly the ones created by makeDb(). `isTable` marks them.
class PArr<T extends object> extends Array<T> {
  /** True only for the canonical per-table arrays held on `db`. */
  isTable = false;
  constructor(public table: keyof typeof TABLE_NAMES) {
    super();
    this.isTable = true;
  }

  private derived(): void { this.isTable = false; }

  push(...items: T[]): number {
    const r = Array.prototype.push.apply(this, items as any);
    if (this.isTable) afterChange(this.table);
    return r;
  }

  splice(start: number, deleteCount?: number, ...items: T[]): T[] {
    const r = Array.prototype.splice.apply(this, [start, deleteCount ?? 0, ...items] as any);
    if (this.isTable) afterChange(this.table);
    return r;
  }

  // Species hook: force all derived arrays to be plain Arrays.
  static get [Symbol.species]() { return Array; }
}
const TABLE_NAMES = {
  users: 'users', farmers: 'farmers', farms: 'farms', fpos: 'fpos', fpoFarmers: 'fpoFarmers',
  crops: 'crops', produce: 'produce', quality: 'quality', orders: 'orders',
  orderHistory: 'orderHistory', payments: 'payments', aggregationBatches: 'aggregationBatches',
  aggregationItems: 'aggregationItems', inventory: 'inventory', shipments: 'shipments',
  traceBatches: 'traceBatches', traceEvents: 'traceEvents', notifications: 'notifications',
  aiRecommendations: 'aiRecommendations', reviews: 'reviews', governmentSchemes: 'governmentSchemes',
  marketPrices: 'marketPrices', messages: 'messages',
  escrows: 'escrows', escrowLogs: 'escrowLogs', blockchain: 'blockchain',
  requirements: 'requirements',
} as const;

// Build the in-memory `db` whose tables are PersistentArrays.
function makeDb() {
  const o: any = {};
  (Object.keys(TABLE_NAMES) as (keyof typeof TABLE_NAMES)[]).forEach((k) => { o[k] = new PArr(TABLE_NAMES[k]); });
  return o as {
    users: PArr<User>; farmers: PArr<FarmerProfile>; farms: PArr<Farm>; fpos: PArr<Fpo>;
    fpoFarmers: PArr<FpoFarmer>; crops: PArr<Crop>; produce: PArr<ProduceListing>;
    quality: PArr<QualityAssessment>; orders: PArr<Order>; orderHistory: PArr<OrderStatusHistory>;
    payments: PArr<Payment>; aggregationBatches: PArr<AggregationBatch>;
    aggregationItems: PArr<AggregationItem>; inventory: PArr<Inventory>;
    shipments: PArr<Shipment>; traceBatches: PArr<TraceabilityBatch>;
    traceEvents: PArr<TraceabilityEvent>; notifications: PArr<AppNotification>;
    aiRecommendations: PArr<AIRecommendation>; reviews: PArr<Review>;
    governmentSchemes: PArr<GovernmentScheme>; marketPrices: PArr<MarketPrice>;
    messages: PArr<Message>;
    escrows: PArr<EscrowTransaction>; escrowLogs: PArr<EscrowAuditLog>;
    blockchain: PArr<BlockchainRecord>; requirements: PArr<Requirement>;
  };
}
export const db = makeDb();

// ---- change / persist machinery ----
let hydrating = true;
const dirty = new Set<string>();
let flushTimer: any = null;

function afterChange(table: string) {
  if (hydrating) return;
  dirty.add(table);
  emit();
  scheduleFlush();
}

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    if (hydrating || !dirty.size) return;
    const tables = Array.from(dirty);
    dirty.clear();
    try {
      await Promise.all(tables.map((t) => (dexie as any)[t].bulkPut([...(db as any)[t]])));
    } catch (e) { /* swallow to avoid breaking UI */ }
  }, 120);
}

// On any external emit, also schedule a flush (covers item-property writes).
const listeners = new Set<() => void>();
export function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function emit() { listeners.forEach((fn) => fn()); scheduleFlush(); }

// Expose the authoritative store instance for automated UI verification.
// Re-importing this file from an evaluate() context resolves through Vite to a
// *different* module record with its own (empty) `db`, which made every
// table look empty to the sweep. Tests must read `window.__knDb` instead.
if (typeof window !== 'undefined') {
  (window as any).__knDb = db;
}

// ---- id helper ----
let counter = 1000;
export function nextId(prefix: string) { counter += 1; return `${prefix}${counter}${Date.now().toString(36).slice(-3)}`; }

// ---- hydration + seed ----

// Bump this whenever the shape or content of the seed dataset changes. A
// browser that already holds an older dataset is wiped and reseeded on the next
// load, so testers never have to clear IndexedDB by hand.
const SEED_VERSION = '2026-08-31-multiactor';

function safeGet(key: string): string | null {
  try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch { return null; }
}
function safeSet(key: string, value: string) {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); } catch { /* private mode */ }
}

export const whenReady: Promise<void> = (async () => {
  await dexie.open();
  const tableKeys = Object.keys(TABLE_NAMES) as (keyof typeof TABLE_NAMES)[];
  for (const k of tableKeys) {
    const rows = await (dexie as any)[k].toArray();
    const arr = (db as any)[k] as PArr<any>;
    if (rows.length) arr.push(...rows);
  }
  if (!db.users.length || safeGet('fl_seed_version') !== SEED_VERSION) {
    // First run, or the stored dataset predates the current seed. Rebuild it so
    // every role (farmer / FPO / buyer) has its own realistic records.
    await resetDatabase();
    safeSet('fl_seed_version', SEED_VERSION);
  } else {
    // Incremental migrations for databases created before a table existed.
    seedRequirements();
    // Backfill AI recommendations: older seeded datasets (or stores whose
    // first seed raced the Dexie flush) can hold zero rows, which left the
    // FPO dashboard AI card permanently empty.
    if (!db.aiRecommendations.length) seedRecommendations();
  }
  hydrating = false;
  emit();
})();

// Procurement requirements. These are the single source shared by the buyer's
// "Procurement Requirements" screen and the FPO's "Procurement Marketplace",
// so a buyer publishing an RFQ makes it visible to FPOs immediately.
function seedRequirements() {
  if (db.requirements.length) return;
  db.requirements.push(
    { id: 'RFQ-2026-001', buyerId: 'U-B001', buyerName: 'FreshRoots Retail', buyerLocation: 'Mumbai APMC', crop: 'Tomato', variety: 'Hybrid Roma', quantity: 5000, unit: 'KG', quality: 'A', maxPrice: 2800, deliveryDate: '2026-09-12', deliveryLocation: 'Mumbai APMC', packaging: '20kg Crates', recurring: true, description: 'Weekly supply of uniform, deep-red tomatoes for retail distribution. Cold chain preferred.', status: 'Open', postedDate: '2026-08-24' },
    { id: 'RFQ-2026-002', buyerId: 'U-B001', buyerName: 'FreshRoots Retail', buyerLocation: 'Mumbai APMC', crop: 'Pomegranate', variety: 'Bhagwa', quantity: 2400, unit: 'KG', quality: 'A+', maxPrice: 8600, deliveryDate: '2026-09-18', deliveryLocation: 'Mumbai APMC', packaging: '6kg Cartons', recurring: false, description: 'Export-grade Bhagwa, 250g+ arils, zero bruising. Certificate of quality required per lot.', status: 'Open', postedDate: '2026-08-26' },
    { id: 'RFQ-2026-003', buyerId: 'U-B001', buyerName: 'FreshRoots Retail', buyerLocation: 'Mumbai APMC', crop: 'Onion', variety: 'Nashik Red', quantity: 12000, unit: 'KG', quality: 'B', maxPrice: 2400, deliveryDate: '2026-09-05', deliveryLocation: 'Mumbai APMC', packaging: '50kg Mesh Bags', recurring: true, description: 'Standing monthly requirement. Cured, 50-70mm bulbs with sprouting below 2%.', status: 'Quoted', postedDate: '2026-08-18' },
    { id: 'RFQ-2026-004', buyerId: 'U-B001', buyerName: 'FreshRoots Retail', buyerLocation: 'Mumbai APMC', crop: 'Potato', variety: 'Kufri Jyoti', quantity: 8000, unit: 'KG', quality: 'B', maxPrice: 1950, deliveryDate: '2026-09-22', deliveryLocation: 'Mumbai APMC', packaging: '50kg Jumbo Bags', recurring: false, description: 'Processing-grade potato for our snack line. Re-sorted lots acceptable.', status: 'Open', postedDate: '2026-08-27' },
    { id: 'RFQ-2026-005', buyerId: 'U-B002', buyerName: 'Star Agrofoods', buyerLocation: 'Pune, Maharashtra', crop: 'Cotton', variety: 'Bt Cotton', quantity: 9000, unit: 'KG', quality: 'A', maxPrice: 7300, deliveryDate: '2026-09-28', deliveryLocation: 'Pune, Maharashtra', packaging: 'Baled', recurring: false, description: 'Long-staple cotton for our spinning unit. Trash content must stay under 2%.', status: 'Open', postedDate: '2026-08-28' },
    { id: 'RFQ-2026-006', buyerId: 'U-B002', buyerName: 'Star Agrofoods', buyerLocation: 'Pune, Maharashtra', crop: 'Grapes', variety: 'Thompson Seedless', quantity: 3000, unit: 'KG', quality: 'A', maxPrice: 7000, deliveryDate: '2026-09-08', deliveryLocation: 'Pune, Maharashtra', packaging: '5kg Punnets', recurring: true, description: 'Table grapes for supermarket chains. 16mm+ berry size, no shatter.', status: 'Open', postedDate: '2026-08-22' },
    { id: 'RFQ-2026-007', buyerId: 'U-B003', buyerName: 'Organic Basket', buyerLocation: 'Bengaluru, Karnataka', crop: 'Banana', variety: 'Grand Naine', quantity: 6000, unit: 'KG', quality: 'A', maxPrice: 2200, deliveryDate: '2026-09-15', deliveryLocation: 'Bengaluru, Karnataka', packaging: '13kg Cartons', recurring: true, description: 'Weekly replenishment for 42 stores. Ripening-stage fruit, uniform finger length.', status: 'Open', postedDate: '2026-08-25' },
    { id: 'RFQ-2026-008', buyerId: 'U-B003', buyerName: 'Organic Basket', buyerLocation: 'Bengaluru, Karnataka', crop: 'Soybean', variety: 'JS-9304', quantity: 4500, unit: 'KG', quality: 'B', maxPrice: 4900, deliveryDate: '2026-09-30', deliveryLocation: 'Bengaluru, Karnataka', packaging: '50kg Bags', recurring: false, description: 'Non-GMO soybean for our tofu line. Moisture below 11% on arrival.', status: 'Quoted', postedDate: '2026-08-20' },
  );
}

// ---------------------------------------------------------------------------
// Demo dataset.
//
// This is a MULTI-ACTOR dataset on purpose: six farmers (five of them FPO
// members, one independent), two FPOs, three buyers and an admin, with produce
// sold by both farmers and FPOs, aggregation batches that tie member harvests
// to FPO stock, and orders spread across the whole lifecycle for every
// buyer/seller pair.
//
// It used to be a single farmer / single FPO / single buyer, which made role
// isolation impossible to test: every screen silently showed the same one
// actor's data no matter who was logged in.
// ---------------------------------------------------------------------------

type SeedFarmer = {
  id: string; userId: string; name: string; email: string; phone: string;
  village: string; district: string; state: string;
  fpo: string;              // '' for independent farmers
  acres: number; soil: string; irrigation: string;
  lat: number; lng: number;
  since: string;
};

const FARMERS: SeedFarmer[] = [
  { id: 'F101', userId: 'U-F101', name: 'Rajesh Kulkarni', email: 'rajesh@farm.in', phone: '+919820011201', village: 'Pimpalgaon', district: 'Nashik', state: 'Maharashtra', fpo: 'FPO01', acres: 8.5, soil: 'Black Soil', irrigation: 'Drip + Borewell', lat: 20.1120, lng: 73.7900, since: '2025-06-14' },
  { id: 'F102', userId: 'U-F102', name: 'Samarth Patil', email: 'samarth@farm.in', phone: '+919820011223', village: 'Ozar', district: 'Pune', state: 'Maharashtra', fpo: 'FPO01', acres: 12.5, soil: 'Black Soil', irrigation: 'Drip + Borewell', lat: 18.5204, lng: 73.8567, since: '2026-01-12' },
  { id: 'F103', userId: 'U-F103', name: 'Anita Deshmukh', email: 'anita@farm.in', phone: '+919820011203', village: 'Kadegaon', district: 'Sangli', state: 'Maharashtra', fpo: 'FPO01', acres: 6.2, soil: 'Red Laterite', irrigation: 'Sprinkler', lat: 17.0190, lng: 74.3300, since: '2025-03-02' },
  { id: 'F104', userId: 'U-F104', name: 'Vijay Shinde', email: 'vijay@farm.in', phone: '+919820011204', village: 'Sangamner', district: 'Ahmednagar', state: 'Maharashtra', fpo: 'FPO02', acres: 15.0, soil: 'Medium Black', irrigation: 'Canal + Drip', lat: 19.5700, lng: 74.2100, since: '2024-11-20' },
  { id: 'F105', userId: 'U-F105', name: 'Priya More', email: 'priya@farm.in', phone: '+919820011205', village: 'Phaltan', district: 'Satara', state: 'Maharashtra', fpo: 'FPO02', acres: 9.8, soil: 'Black Soil', irrigation: 'Drip', lat: 17.9900, lng: 74.4300, since: '2025-08-09' },
  { id: 'F106', userId: 'U-F106', name: 'Imran Shaikh', email: 'imran@farm.in', phone: '+919820011206', village: 'Pandharpur', district: 'Solapur', state: 'Maharashtra', fpo: '', acres: 11.4, soil: 'Sandy Loam', irrigation: 'Borewell', lat: 17.6800, lng: 75.3300, since: '2026-02-18' },
];

const FPO_LIST = [
  { id: 'FPO01', userId: 'U-FPO01', name: 'Sahyadri Producer Co.', code: 'FPO01', location: 'Nashik', state: 'Maharashtra' },
  { id: 'FPO02', userId: 'U-FPO02', name: 'Krishna Valley FPC', code: 'FPO02', location: 'Satara', state: 'Maharashtra' },
];

const BUYERS = [
  { id: 'U-B001', name: 'FreshRoots Retail', email: 'procurement@freshroots.com', phone: '+919820011301', city: 'Mumbai', state: 'Maharashtra', since: '2025-12-20' },
  { id: 'U-B002', name: 'Star Agrofoods', email: 'buys@staragrofoods.in', phone: '+919820011302', city: 'Pune', state: 'Maharashtra', since: '2025-09-04' },
  { id: 'U-B003', name: 'Organic Basket', email: 'sourcing@organicbasket.co', phone: '+919820011303', city: 'Bengaluru', state: 'Karnataka', since: '2026-04-11' },
];

interface CropMeta { name: string; category: string; variety: string; color: string; size: string; img: string; }
const CROP_META: Record<string, CropMeta> = {
  C01: { name: 'Tomato', category: 'Vegetables', variety: 'Hybrid Roma', color: 'Deep Red', size: 'Medium-Large', img: registryPhoto('photo-1592924357228-91a4daadcfea') },
  C02: { name: 'Onion', category: 'Vegetables', variety: 'Nashik Red', color: 'Red', size: '50-70mm', img: registryPhoto('photo-1618512496248-a07fe83aa8cb') },
  C03: { name: 'Wheat', category: 'Grains', variety: 'Sharbati', color: 'Golden', size: 'Uniform', img: registryPhoto('photo-1574323347407-f5e1ad6d020b') },
  C04: { name: 'Pomegranate', category: 'Cash Crops', variety: 'Bhagwa', color: 'Deep Red', size: 'Large (250g+)', img: registryPhoto('photo-1615485290382-441e4d049cb5') },
  C05: { name: 'Potato', category: 'Vegetables', variety: 'Kufri Jyoti', color: 'Light Brown', size: '40-60mm', img: registryPhoto('photo-1518977676601-b53f82aba655') },
  C06: { name: 'Soybean', category: 'Grains', variety: 'JS-9304', color: 'Yellow', size: 'Uniform', img: registryPhoto('photo-1599940824399-b87987ceb72a') },
  C07: { name: 'Cotton', category: 'Cash Crops', variety: 'Bt Cotton', color: 'White', size: 'Long staple', img: registryPhoto('photo-1606041008023-472dfb5e530f') },
  C08: { name: 'Grapes', category: 'Cash Crops', variety: 'Thompson Seedless', color: 'Pale Green', size: '16mm+', img: registryPhoto('photo-1600271886742-f049cd451bba') },
  C09: { name: 'Banana', category: 'Cash Crops', variety: 'Grand Naine', color: 'Yellow-Green', size: '7-8 inch', img: registryPhoto('photo-1574226516831-e1dff420e562') },
};

// Produce lots. `seller` is a farmer id (F1xx) or an FPO id (FPO0x).
const LOTS: Array<{
  id: string; seller: string; cropId: string; qty: number; taken: number;
  price: number; harvest: string; listed: string; grade: string; score: number;
  status?: ListingStatus;
}> = [
  // --- F101 Rajesh Kulkarni, Pimpalgaon (Nashik) — FPO01 ---
  { id: 'PL2001', seller: 'F101', cropId: 'C01', qty: 4000, taken: 1500, price: 2650, harvest: '2026-08-21', listed: '2026-08-11', grade: 'A', score: 91 },
  { id: 'PL2002', seller: 'F101', cropId: 'C08', qty: 2500, taken: 900, price: 6800, harvest: '2026-08-14', listed: '2026-08-09', grade: 'A', score: 93 },
  { id: 'PL2015', seller: 'F101', cropId: 'C02', qty: 2000, taken: 1200, price: 2290, harvest: '2026-08-19', listed: '2026-08-12', grade: 'A', score: 87 },
  // --- F102 Samarth Patil, Ozar (Pune) — FPO01 ---
  { id: 'PL2003', seller: 'F102', cropId: 'C01', qty: 2500, taken: 1700, price: 2700, harvest: '2026-08-22', listed: '2026-08-10', grade: 'A', score: 92 },
  { id: 'PL2004', seller: 'F102', cropId: 'C02', qty: 1800, taken: 800, price: 2350, harvest: '2026-08-20', listed: '2026-08-09', grade: 'A', score: 88 },
  { id: 'PL2005', seller: 'F102', cropId: 'C04', qty: 1500, taken: 1100, price: 8200, harvest: '2026-08-18', listed: '2026-08-08', grade: 'A', score: 95 },
  { id: 'PL2006', seller: 'F102', cropId: 'C05', qty: 4000, taken: 2000, price: 1850, harvest: '2026-08-24', listed: '2026-08-07', grade: 'B', score: 84 },
  // --- F103 Anita Deshmukh, Kadegaon (Sangli) — FPO01 ---
  { id: 'PL2007', seller: 'F103', cropId: 'C06', qty: 3000, taken: 3200, price: 4750, harvest: '2026-08-12', listed: '2026-08-06', grade: 'B', score: 82, status: 'SOLD_OUT' },
  { id: 'PL2008', seller: 'F103', cropId: 'C03', qty: 5000, taken: 2500, price: 2400, harvest: '2026-04-20', listed: '2026-04-10', grade: 'B', score: 79 },
  // --- F104 Vijay Shinde, Sangamner (Ahmednagar) — FPO02 ---
  { id: 'PL2009', seller: 'F104', cropId: 'C07', qty: 3500, taken: 2500, price: 7150, harvest: '2026-08-15', listed: '2026-08-05', grade: 'A', score: 88 },
  { id: 'PL2010', seller: 'F104', cropId: 'C02', qty: 6000, taken: 4300, price: 2280, harvest: '2026-08-17', listed: '2026-08-04', grade: 'A', score: 87 },
  // --- F105 Priya More, Phaltan (Satara) — FPO02 ---
  { id: 'PL2011', seller: 'F105', cropId: 'C09', qty: 4500, taken: 2900, price: 2100, harvest: '2026-08-23', listed: '2026-08-13', grade: 'A', score: 90 },
  { id: 'PL2012', seller: 'F105', cropId: 'C05', qty: 5200, taken: 2200, price: 1800, harvest: '2026-08-25', listed: '2026-08-14', grade: 'B', score: 83 },
  // --- F106 Imran Shaikh, Pandharpur (Solapur) — independent, sells direct ---
  { id: 'PL2013', seller: 'F106', cropId: 'C01', qty: 3000, taken: 0, price: 2780, harvest: '2026-08-26', listed: '2026-08-15', grade: 'A', score: 90 },
  { id: 'PL2014', seller: 'F106', cropId: 'C02', qty: 2500, taken: 0, price: 2300, harvest: '2026-08-25', listed: '2026-08-16', grade: 'B', score: 85 },
  // --- FPO01 Sahyadri Producer Co. — aggregated member stock ---
  { id: 'PL3001', seller: 'FPO01', cropId: 'C01', qty: 12000, taken: 5200, price: 2600, harvest: '2026-08-21', listed: '2026-08-12', grade: 'A', score: 91 },
  { id: 'PL3002', seller: 'FPO01', cropId: 'C02', qty: 9000, taken: 6000, price: 2250, harvest: '2026-08-19', listed: '2026-08-11', grade: 'A', score: 88 },
  { id: 'PL3003', seller: 'FPO01', cropId: 'C08', qty: 6000, taken: 1200, price: 6700, harvest: '2026-08-14', listed: '2026-08-10', grade: 'A', score: 93 },
  { id: 'PL3004', seller: 'FPO01', cropId: 'C04', qty: 3500, taken: 1500, price: 8100, harvest: '2026-08-18', listed: '2026-08-09', grade: 'A', score: 94 },
  { id: 'PL3009', seller: 'FPO01', cropId: 'C03', qty: 6000, taken: 6000, price: 2380, harvest: '2026-04-22', listed: '2026-04-12', grade: 'B', score: 79, status: 'SOLD_OUT' },
  // --- FPO02 Krishna Valley FPC — aggregated member stock ---
  { id: 'PL3005', seller: 'FPO02', cropId: 'C07', qty: 9000, taken: 4000, price: 7050, harvest: '2026-08-15', listed: '2026-08-08', grade: 'A', score: 87 },
  { id: 'PL3006', seller: 'FPO02', cropId: 'C09', qty: 8000, taken: 4500, price: 2050, harvest: '2026-08-23', listed: '2026-08-13', grade: 'A', score: 90 },
  { id: 'PL3007', seller: 'FPO02', cropId: 'C05', qty: 11000, taken: 5000, price: 1780, harvest: '2026-08-25', listed: '2026-08-14', grade: 'B', score: 83 },
  { id: 'PL3008', seller: 'FPO02', cropId: 'C02', qty: 7000, taken: 3500, price: 2260, harvest: '2026-08-17', listed: '2026-08-07', grade: 'A', score: 86 },
];

// Aggregation: which member lots were pooled into each FPO batch.
const AGGREGATION: Array<{ id: string; fpoId: string; cropId: string; status: 'OPEN' | 'LISTED'; createdAt: string; items: Array<[farmerId: string, produceId: string, qty: number]> }> = [
  { id: 'AGG-001', fpoId: 'FPO01', cropId: 'C01', status: 'LISTED', createdAt: '2026-08-12', items: [['F101', 'PL2001', 1500], ['F102', 'PL2003', 1200]] },
  { id: 'AGG-002', fpoId: 'FPO01', cropId: 'C02', status: 'LISTED', createdAt: '2026-08-11', items: [['F101', 'PL2015', 1200], ['F102', 'PL2004', 800]] },
  { id: 'AGG-003', fpoId: 'FPO01', cropId: 'C08', status: 'LISTED', createdAt: '2026-08-10', items: [['F101', 'PL2002', 900]] },
  { id: 'AGG-004', fpoId: 'FPO01', cropId: 'C04', status: 'OPEN', createdAt: '2026-08-09', items: [['F102', 'PL2005', 700]] },
  { id: 'AGG-005', fpoId: 'FPO01', cropId: 'C03', status: 'LISTED', createdAt: '2026-04-12', items: [['F103', 'PL2008', 2500]] },
  { id: 'AGG-006', fpoId: 'FPO02', cropId: 'C07', status: 'LISTED', createdAt: '2026-08-08', items: [['F104', 'PL2009', 2500]] },
  { id: 'AGG-007', fpoId: 'FPO02', cropId: 'C09', status: 'LISTED', createdAt: '2026-08-13', items: [['F105', 'PL2011', 2000]] },
  { id: 'AGG-008', fpoId: 'FPO02', cropId: 'C05', status: 'LISTED', createdAt: '2026-08-14', items: [['F105', 'PL2012', 2200]] },
  { id: 'AGG-009', fpoId: 'FPO02', cropId: 'C02', status: 'OPEN', createdAt: '2026-08-16', items: [['F104', 'PL2010', 1800]] },
];

// Orders spanning the whole lifecycle, for every buyer and every seller.
const ORDERS: Array<{
  id: string; buyerId: string; sellerId: string; produceId: string;
  qty: number; rate: number; status: OrderStatus; placed: string; daysOut: number;
  rating?: number;
}> = [
  // --- B001 FreshRoots Retail (Mumbai) ---
  { id: 'KNX-2026-1001', buyerId: 'U-B001', sellerId: 'F102', produceId: 'PL2003', qty: 500, rate: 37, status: 'DELIVERED', placed: '2026-08-10', daysOut: 3, rating: 5 },
  { id: 'KNX-2026-1002', buyerId: 'U-B001', sellerId: 'FPO01', produceId: 'PL3001', qty: 3000, rate: 28, status: 'DELIVERED', placed: '2026-08-08', daysOut: 5, rating: 5 },
  { id: 'KNX-2026-1003', buyerId: 'U-B001', sellerId: 'F102', produceId: 'PL2005', qty: 400, rate: 86, status: 'DELIVERED', placed: '2026-08-12', daysOut: 4, rating: 4 },
  { id: 'KNX-2026-1004', buyerId: 'U-B001', sellerId: 'FPO02', produceId: 'PL3007', qty: 5000, rate: 19, status: 'SHIPPED', placed: '2026-08-20', daysOut: 6 },
  { id: 'KNX-2026-1005', buyerId: 'U-B001', sellerId: 'F103', produceId: 'PL2007', qty: 2000, rate: 49, status: 'DELIVERED', placed: '2026-08-14', daysOut: 4, rating: 4 },
  { id: 'KNX-2026-1006', buyerId: 'U-B001', sellerId: 'FPO01', produceId: 'PL3002', qty: 6000, rate: 24, status: 'PROCESSING', placed: '2026-08-24', daysOut: 5 },
  { id: 'KNX-2026-1007', buyerId: 'U-B001', sellerId: 'F104', produceId: 'PL2010', qty: 2500, rate: 24, status: 'READY_FOR_PICKUP', placed: '2026-08-25', daysOut: 4 },
  { id: 'KNX-2026-1008', buyerId: 'U-B001', sellerId: 'F105', produceId: 'PL2012', qty: 3000, rate: 19, status: 'CONFIRMED', placed: '2026-08-26', daysOut: 5 },
  { id: 'KNX-2026-1009', buyerId: 'U-B001', sellerId: 'F106', produceId: 'PL2013', qty: 1200, rate: 29, status: 'PENDING', placed: '2026-08-28', daysOut: 6 },
  { id: 'KNX-2026-1010', buyerId: 'U-B001', sellerId: 'FPO02', produceId: 'PL3006', qty: 2000, rate: 22, status: 'CANCELLED', placed: '2026-08-18', daysOut: 4 },
  // --- B002 Star Agrofoods (Pune) ---
  { id: 'KNX-2026-1011', buyerId: 'U-B002', sellerId: 'F101', produceId: 'PL2001', qty: 1500, rate: 28, status: 'DELIVERED', placed: '2026-08-11', daysOut: 3, rating: 5 },
  { id: 'KNX-2026-1012', buyerId: 'U-B002', sellerId: 'FPO01', produceId: 'PL3003', qty: 1200, rate: 70, status: 'DELIVERED', placed: '2026-08-09', daysOut: 4, rating: 5 },
  { id: 'KNX-2026-1013', buyerId: 'U-B002', sellerId: 'F104', produceId: 'PL2009', qty: 2000, rate: 74, status: 'DELIVERED', placed: '2026-08-15', daysOut: 5, rating: 4 },
  { id: 'KNX-2026-1014', buyerId: 'U-B002', sellerId: 'FPO02', produceId: 'PL3005', qty: 4000, rate: 72, status: 'SHIPPED', placed: '2026-08-22', daysOut: 6 },
  { id: 'KNX-2026-1015', buyerId: 'U-B002', sellerId: 'F102', produceId: 'PL2004', qty: 800, rate: 25, status: 'PENDING', placed: '2026-08-27', daysOut: 5 },
  { id: 'KNX-2026-1016', buyerId: 'U-B002', sellerId: 'F103', produceId: 'PL2008', qty: 3000, rate: 25, status: 'ACCEPTED', placed: '2026-08-29', daysOut: 6 },
  { id: 'KNX-2026-1017', buyerId: 'U-B002', sellerId: 'FPO01', produceId: 'PL3004', qty: 900, rate: 84, status: 'PROCESSING', placed: '2026-08-24', daysOut: 5 },
  { id: 'KNX-2026-1018', buyerId: 'U-B002', sellerId: 'F105', produceId: 'PL2011', qty: 1800, rate: 22, status: 'CONFIRMED', placed: '2026-08-26', daysOut: 5 },
  { id: 'KNX-2026-1019', buyerId: 'U-B002', sellerId: 'F106', produceId: 'PL2014', qty: 1500, rate: 24, status: 'CANCELLED', placed: '2026-08-19', daysOut: 4 },
  // --- B003 Organic Basket (Bengaluru) ---
  { id: 'KNX-2026-1020', buyerId: 'U-B003', sellerId: 'FPO01', produceId: 'PL3004', qty: 600, rate: 85, status: 'DELIVERED', placed: '2026-08-13', daysOut: 6, rating: 5 },
  { id: 'KNX-2026-1021', buyerId: 'U-B003', sellerId: 'F101', produceId: 'PL2002', qty: 800, rate: 71, status: 'DELIVERED', placed: '2026-08-16', daysOut: 5, rating: 4 },
  // FPO02 needs at least one *realised* order of its own: without it the
  // settlement ledger only ever had one FPO on it, and the partial-selection
  // behaviour (select-all then deselect one row) was untestable — deselecting
  // the only row is "none", not "partial".
  { id: 'KNX-2026-1028', buyerId: 'U-B003', sellerId: 'FPO02', produceId: 'PL3008', qty: 1000, rate: 24, status: 'DELIVERED', placed: '2026-08-12', daysOut: 5, rating: 5 },
  { id: 'KNX-2026-1022', buyerId: 'U-B003', sellerId: 'FPO02', produceId: 'PL3008', qty: 3500, rate: 24, status: 'SHIPPED', placed: '2026-08-21', daysOut: 7 },
  { id: 'KNX-2026-1023', buyerId: 'U-B003', sellerId: 'F102', produceId: 'PL2006', qty: 2000, rate: 19, status: 'DELIVERED', placed: '2026-08-17', daysOut: 4, rating: 3 },
  { id: 'KNX-2026-1024', buyerId: 'U-B003', sellerId: 'FPO01', produceId: 'PL3001', qty: 2200, rate: 27, status: 'READY_FOR_PICKUP', placed: '2026-08-25', daysOut: 7 },
  { id: 'KNX-2026-1025', buyerId: 'U-B003', sellerId: 'F103', produceId: 'PL2007', qty: 1200, rate: 49, status: 'CONFIRMED', placed: '2026-08-27', daysOut: 6 },
  { id: 'KNX-2026-1026', buyerId: 'U-B003', sellerId: 'F105', produceId: 'PL2011', qty: 900, rate: 22, status: 'PENDING', placed: '2026-08-29', daysOut: 6 },
  { id: 'KNX-2026-1027', buyerId: 'U-B003', sellerId: 'FPO02', produceId: 'PL3006', qty: 2500, rate: 21, status: 'ACCEPTED', placed: '2026-08-30', daysOut: 7 },
];

// The happy path every order walks, plus the terminal cancel branch.
const LIFECYCLE: OrderStatus[] = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED'];

const STATUS_NOTE: Record<string, string> = {
  PENDING: 'Order placed by buyer',
  ACCEPTED: 'Seller accepted the order',
  CONFIRMED: 'Buyer confirmed terms and dispatch window',
  PROCESSING: 'Lot moved to grading and packing',
  READY_FOR_PICKUP: 'Packed and staged for pickup',
  SHIPPED: 'Handed to the logistics partner',
  DELIVERED: 'Delivered and signed for at destination',
  CANCELLED: 'Cancelled before dispatch',
};

const SHIPMENT_FOR: Partial<Record<OrderStatus, ShipmentStatus>> = {
  ACCEPTED: 'PENDING',
  CONFIRMED: 'PENDING',
  PROCESSING: 'PICKUP_SCHEDULED',
  READY_FOR_PICKUP: 'PICKED_UP',
  SHIPPED: 'IN_TRANSIT',
  DELIVERED: 'DELIVERED',
};

const ESCROW_FOR: Record<OrderStatus, EscrowStatus> = {
  PENDING: 'INITIATED',
  PENDING_PAYMENT: 'INITIATED',
  PAYMENT_PROCESSING: 'INITIATED',
  ESCROW_FUNDED: 'HELD',
  ACCEPTED: 'HELD',
  CONFIRMED: 'HELD',
  QUALITY_VERIFIED: 'HELD',
  PREPARING: 'HELD',
  PROCESSING: 'HELD',
  PICKUP_SCHEDULED: 'HELD',
  READY_FOR_DISPATCH: 'HELD',
  READY_FOR_PICKUP: 'HELD',
  PACKED: 'HELD',
  SHIPPED: 'HELD',
  IN_TRANSIT: 'HELD',
  OUT_FOR_DELIVERY: 'HELD',
  DELIVERED: 'DELIVERY_VERIFIED',
  BUYER_CONFIRMATION: 'HELD',
  PAYMENT_RELEASED: 'RELEASED',
  COMPLETED: 'RELEASED',
  DISPUTED: 'DISPUTED',
  UNDER_REVIEW: 'DISPUTED',
  RESOLVED: 'RELEASED',
  CANCELLED: 'REFUNDED',
  REFUNDED: 'REFUNDED',
};

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function ts(iso: string, hour: number): string {
  return `${iso}T${String(hour).padStart(2, '0')}:00:00Z`;
}

function money(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

// Deterministic 64-hex digest so the demo ledger is stable across reloads.
function digest(seed: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < seed.length; i += 1) {
    const c = seed.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = (b + Math.imul(c + i, 0x85ebca6b)) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 4; i += 1) {
    a = Math.imul(a ^ (a >>> 15), 0x2545f491) >>> 0;
    b = Math.imul(b ^ (b >>> 13), 0x9e3779b1) >>> 0;
    out += (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}

// Simple hash-chained ledger writer used while seeding.
let chainTip: string | null = null;
let blockNumber = 0;
function writeBlock(entityType: BlockEntityType, entityId: string, data: string, actor: string) {
  blockNumber += 1;
  const timestamp = new Date().toISOString();
  const hash = digest(`${chainTip ?? 'genesis'}${data}${timestamp}`);
  db.blockchain.push({
    id: `BLK-${String(blockNumber).padStart(4, '0')}`,
    blockNumber,
    entityType,
    entityId,
    data,
    hash,
    previousHash: chainTip,
    timestamp,
    actor,
  });
  chainTip = hash;
}

function seedRecommendations() {
  let recId = 0;
  const rec = (targetUserId: string, targetRole: Role, type: RecType, crop: string, region: string, message: string, createdAt: string) => {
    recId += 1;
    db.aiRecommendations.push({ id: `REC-${String(recId).padStart(3, '0')}`, targetUserId, targetRole, type, crop, region, message, createdAt });
  };

  FARMERS.forEach((f) => {
    const crop = db.produce.find((p) => p.farmerId === f.id && p.status === 'ACTIVE')?.cropName ?? 'Tomato';
    rec(f.userId, 'FARMER', 'LIST_NOW', crop, f.district, `List your ${crop} now — ${f.district} mandi is 4% above your asking price.`, '2026-08-30');
    rec(f.userId, 'FARMER', 'PRICE_HOLD', crop, f.district, `Hold 30% of your ${crop} lot; the model sees a price rise in 10-12 days.`, '2026-08-29');
    rec(f.userId, 'FARMER', 'BULK', crop, f.district, f.fpo ? `Pool with ${f.fpo} to reach bulk-buyer minimum quantities.` : 'Join a nearby FPO to access bulk-buyer demand.', '2026-08-28');
  });
  FPO_LIST.forEach((o) => {
    rec(o.userId, 'FPO', 'BULK', 'Tomato', o.location, 'Aggregate member tomato now — three open RFQs exceed 12,000 KG combined.', '2026-08-30');
    rec(o.userId, 'FPO', 'REGION', 'Onion', o.location, 'Mumbai buyers are paying a 6% premium over your local mandi for onion.', '2026-08-29');
    rec(o.userId, 'FPO', 'LIST_NOW', 'Pomegranate', o.location, 'Export-grade pomegranate demand is peaking; list within 48 hours.', '2026-08-28');
  });
  BUYERS.forEach((b) => {
    rec(b.id, 'BUYER', 'BULK', 'Tomato', b.city, 'Consolidate your tomato buys into one FPO lot to save ~7% on freight.', '2026-08-30');
    rec(b.id, 'BUYER', 'WAIT', 'Onion', b.city, 'Onion prices are expected to soften 5% next week — delay non-urgent buys.', '2026-08-29');
    rec(b.id, 'BUYER', 'REGION', 'Banana', b.city, 'Satara FPOs can supply your banana requirement with 1-day transit.', '2026-08-28');
  });
}

async function seed() {
  // ---------------- users ----------------
  FARMERS.forEach((f) => {
    db.users.push({ id: f.userId, name: f.name, email: f.email, phone: f.phone, role: 'FARMER', status: 'ACTIVE', createdAt: f.since });
  });
  FPO_LIST.forEach((o) => {
    db.users.push({ id: o.userId, name: o.name, email: `${o.code.toLowerCase()}@fpo.coop`, phone: `+9198200112${o.id.slice(-2)}`, role: 'FPO', status: 'ACTIVE', createdAt: '2025-05-18' });
  });
  BUYERS.forEach((b) => {
    db.users.push({ id: b.id, name: b.name, email: b.email, phone: b.phone, role: 'BUYER', status: 'ACTIVE', createdAt: b.since });
  });
  db.users.push({ id: 'U-A001', name: 'KisanNexus Admin', email: 'admin@kisanexus.com', phone: '+919820011400', role: 'ADMIN', status: 'ACTIVE', createdAt: '2025-01-06' });

  // ---------------- farmer profiles, farms, FPOs, membership ----------------
  FARMERS.forEach((f, i) => {
    db.farmers.push({
      id: f.id, userId: f.userId, code: f.id,
      village: f.village, district: f.district, state: f.state,
      verificationStatus: f.id === 'F106' ? 'PENDING' : 'VERIFIED',
    });
    db.farms.push({
      id: `FARM-${f.id}`, farmerId: f.id,
      location: `${f.village}, ${f.district}, ${f.state}`,
      latitude: f.lat, longitude: f.lng,
      landArea: f.acres, soilType: f.soil, irrigationType: f.irrigation,
    });
    if (f.fpo) db.fpoFarmers.push({ fpoId: f.fpo, farmerId: f.id });
    void i;
  });
  FPO_LIST.forEach((o) => {
    db.fpos.push({ id: o.id, userId: o.userId, name: o.name, code: o.code, location: o.location, state: o.state });
  });

  // ---------------- crops ----------------
  (Object.keys(CROP_META) as (keyof typeof CROP_META)[]).forEach((id) => {
    db.crops.push({ id, name: CROP_META[id].name, category: CROP_META[id].category });
  });

  // ---------------- produce listings + quality certificates ----------------
  const sellerName = new Map<string, string>();
  FARMERS.forEach((f) => sellerName.set(f.id, f.name));
  FPO_LIST.forEach((o) => sellerName.set(o.id, o.name));
  const sellerLocation = new Map<string, string>();
  FARMERS.forEach((f) => sellerLocation.set(f.id, `${f.village}, ${f.district}, ${f.state}`));
  FPO_LIST.forEach((o) => sellerLocation.set(o.id, `${o.location}, ${o.state}`));

  LOTS.forEach((lot) => {
    const meta = CROP_META[lot.cropId];
    const isFpo = lot.seller.startsWith('FPO');
    const available = Math.max(0, lot.qty - lot.taken);
    const listing: ProduceListing = {
      id: lot.id,
      farmerId: isFpo ? '' : lot.seller,
      fpoId: isFpo ? lot.seller : undefined,
      cropId: lot.cropId,
      cropName: meta.name,
      variety: meta.variety,
      quantity: lot.qty,
      availableQuantity: available,
      unit: 'KG',
      expectedPrice: lot.price,
      minimumPrice: Math.round(lot.price * 0.9),
      location: sellerLocation.get(lot.seller) ?? '',
      harvestDate: lot.harvest,
      qualityGrade: lot.grade,
      qualityScore: lot.score,
      status: lot.status ?? (available === 0 ? 'SOLD_OUT' : 'ACTIVE'),
      images: [meta.img],
      createdAt: lot.listed,
      sellerType: isFpo ? 'FPO' : 'FARMER',
      sellerName: sellerName.get(lot.seller) ?? '',
    };
    db.produce.push(listing);

    // One CV certificate per lot — this is what the buyer's Quality screens and
    // the FPO's Quality screens both read.
    const damagePct = lot.score >= 93 ? 0.4 : lot.score >= 88 ? 1.2 : lot.score >= 83 ? 2.8 : 4.6;
    const defects = damagePct < 1 ? [] : lot.score >= 88 ? ['Scuffing'] : lot.score >= 83 ? ['Bruising', 'Moisture'] : ['Shrivelled grain', 'Discolouration'];
    const recs = lot.score >= 92
      ? ['Dispatch within 48 hours', `Maintain 12-14°C cold chain for ${meta.name}`]
      : lot.score >= 85
        ? ['Re-sort before dispatch', 'Target dispatch within 3 weeks']
        : ['Re-grade before bulk storage', 'Check moisture before dispatch'];
    db.quality.push({
      id: `QA-${lot.id}`,
      produceId: lot.id,
      crop: meta.name,
      variety: meta.variety,
      grade: lot.grade,
      qualityScore: lot.score,
      score: lot.score,
      color: meta.color,
      colorQuality: Math.min(99, lot.score + 3),
      size: meta.size,
      sizeUniformity: Math.max(70, lot.score - 4),
      freshnessScore: Math.min(99, lot.score + 2),
      damage: defects.length === 0 ? 'No damage detected' : `${defects.join(' and ')} on ${damagePct}% of the lot`,
      damagePercent: damagePct,
      defects,
      confidence: Math.min(98, lot.score + 2),
      modelVersion: 'farmlink-cv-2.1',
      certificateId: `CERT-MH-2026-${lot.id.slice(2)}`,
      producedAt: lot.harvest,
      recommendations: recs,
    });
    writeBlock('QUALITY', `QA-${lot.id}`, JSON.stringify({ produceId: lot.id, grade: lot.grade, score: lot.score }), 'system');
  });

  // ---------------- aggregation ----------------
  AGGREGATION.forEach((batch) => {
    const meta = CROP_META[batch.cropId];
    const total = batch.items.reduce((sum, [, , q]) => sum + q, 0);
    const grade = batch.items
      .map(([, produceId]) => db.produce.find((p) => p.id === produceId)?.qualityGrade ?? 'B')
      .every((g) => g === 'A') ? 'A' : 'B';
    db.aggregationBatches.push({
      id: batch.id, fpoId: batch.fpoId, cropId: batch.cropId, cropName: meta.name,
      totalQuantity: total, qualityGrade: grade, status: batch.status, createdAt: batch.createdAt,
    });
    batch.items.forEach(([farmerId, produceId, qty], idx) => {
      db.aggregationItems.push({
        id: `${batch.id}-${idx + 1}`, batchId: batch.id, farmerId, produceId,
        quantity: qty,
        qualityGrade: db.produce.find((p) => p.id === produceId)?.qualityGrade ?? 'B',
      });
    });
  });

  // ---------------- FPO inventory ----------------
  // Derived from the FPO's own aggregate lots so the stock hub, marketplace
  // matching and RFQ scoring all agree with each other.
  FPO_LIST.forEach((o) => {
    const crops = new Map<string, { cropId: string; cropName: string; available: number; sold: number; price: number; grades: string[] }>();
    db.produce.filter((p) => p.fpoId === o.id).forEach((p) => {
      const entry = crops.get(p.cropId) ?? { cropId: p.cropId, cropName: p.cropName, available: 0, sold: 0, price: p.expectedPrice, grades: [] };
      entry.available += p.availableQuantity;
      entry.sold += p.quantity - p.availableQuantity;
      entry.price = Math.min(entry.price, p.expectedPrice);
      entry.grades.push(p.qualityGrade);
      crops.set(p.cropId, entry);
    });
    crops.forEach((c, cropId) => {
      db.inventory.push({
        fpoId: o.id, cropId, cropName: c.cropName,
        available: c.available,
        reserved: Math.round(c.available * 0.08),
        sold: c.sold,
        damaged: Math.round(c.available * 0.015),
        avgGrade: c.grades.includes('A') ? 'A' : 'B',
        pricePerKg: Math.round((c.price / 100) * 10) / 10,
      });
    });
  });

  // ---------------- orders, payments, escrow, shipments, traceability ----------------
  const buyerName = new Map(BUYERS.map((b) => [b.id, b.name]));
  const buyerCity = new Map(BUYERS.map((b) => [b.id, `${b.city}, ${b.state}`]));
  const sellerUserId = new Map<string, string>();
  FARMERS.forEach((f) => sellerUserId.set(f.id, f.userId));
  FPO_LIST.forEach((o) => sellerUserId.set(o.id, o.userId));

  ORDERS.forEach((o) => {
    const produce = db.produce.find((p) => p.id === o.produceId);
    if (!produce) return;
    const isFpo = produce.sellerType === 'FPO';
    const sellerId = isFpo ? (produce.fpoId ?? o.sellerId) : produce.farmerId;
    const total = Math.round(o.qty * o.rate);
    const to = buyerCity.get(o.buyerId) ?? 'Pune, Maharashtra';
    const from = produce.location;
    const sellerNameStr = produce.sellerName;

    // --- status history ---
    const reached = LIFECYCLE.indexOf(o.status);
    const stages: OrderStatus[] = o.status === 'CANCELLED'
      ? ['PENDING', 'CANCELLED']
      : LIFECYCLE.slice(0, reached + 1);
    stages.forEach((st, i) => {
      db.orderHistory.push({
        id: `OSH-${o.id}-${i + 1}`, orderId: o.id, status: st,
        timestamp: ts(addDays(o.placed, Math.max(0, i - 1)), 9 + i),
        note: STATUS_NOTE[st],
      });
    });

    const deliveredAt = o.status === 'DELIVERED' ? addDays(o.placed, o.daysOut) : undefined;
    db.orders.push({
      id: o.id,
      buyerId: o.buyerId,
      buyerName: buyerName.get(o.buyerId),
      sellerId,
      sellerType: produce.sellerType,
      status: o.status,
      totalAmount: total,
      deliveryLocation: to,
      createdAt: o.placed,
      deliveredAt,
      items: [{
        id: `OI-${o.id}`, orderId: o.id, produceId: produce.id,
        produce: produce.cropName, cropName: produce.cropName,
        quantity: o.qty, price: o.rate, subtotal: total,
      }],
    });

    // --- payment ---
    const paymentStatus: PaymentStatus = o.status === 'DELIVERED' ? 'PAID' : o.status === 'CANCELLED' ? 'REFUNDED' : 'PENDING';
    const payment: Payment = {
      id: `PAY-${o.id}`, orderId: o.id, buyerId: o.buyerId, sellerId,
      amount: total, transactionId: `TXN${o.id.replace(/[^0-9]/g, '')}`,
      status: paymentStatus, method: 'Escrow',
      paidAt: deliveredAt ? ts(deliveredAt, 16) : undefined,
      createdAt: o.placed,
    };
    db.payments.push(payment);

    // --- escrow + audit trail ---
    const escrowStatus = ESCROW_FOR[o.status];
    const escrow: EscrowTransaction = {
      id: `ESC-${o.id}`, orderId: o.id, paymentId: payment.id,
      buyerId: o.buyerId, sellerId, amount: total,
      status: escrowStatus,
      heldAt: stages.includes('ACCEPTED') ? ts(addDays(o.placed, 1), 11) : undefined,
      deliveryVerifiedAt: deliveredAt ? ts(deliveredAt, 15) : undefined,
      releasedAt: escrowStatus === 'RELEASED' ? ts(addDays(o.placed, o.daysOut + 1), 10) : undefined,
      refundedAt: escrowStatus === 'REFUNDED' ? ts(addDays(o.placed, 2), 12) : undefined,
      refundReason: escrowStatus === 'REFUNDED' ? 'Buyer cancelled before dispatch' : undefined,
      createdAt: o.placed,
    };
    db.escrows.push(escrow);
    db.escrowLogs.push({
      id: `ESL-${o.id}-1`, escrowId: escrow.id, action: 'ESCROW_INITIATED',
      actor: o.buyerId, actorRole: 'BUYER',
      details: `Buyer funded ${money(total)} into escrow for order ${o.id}`,
      createdAt: ts(o.placed, 9),
    });
    if (escrow.heldAt) {
      db.escrowLogs.push({
        id: `ESL-${o.id}-2`, escrowId: escrow.id, action: 'FUNDS_HELD',
        actor: 'system', actorRole: 'ADMIN',
        details: 'Funds locked until delivery is verified',
        createdAt: escrow.heldAt,
      });
    }
    if (escrow.deliveryVerifiedAt) {
      db.escrowLogs.push({
        id: `ESL-${o.id}-3`, escrowId: escrow.id, action: 'DELIVERY_VERIFIED',
        actor: o.buyerId, actorRole: 'BUYER',
        details: 'Buyer confirmed receipt at destination',
        createdAt: escrow.deliveryVerifiedAt,
      });
      db.escrowLogs.push({
        id: `ESL-${o.id}-4`, escrowId: escrow.id, action: 'FUNDS_RELEASED',
        actor: 'system', actorRole: 'ADMIN',
        details: `${money(total)} released to ${sellerNameStr}`,
        createdAt: escrow.releasedAt ?? escrow.deliveryVerifiedAt,
      });
    }
    if (escrow.refundedAt) {
      db.escrowLogs.push({
        id: `ESL-${o.id}-5`, escrowId: escrow.id, action: 'FUNDS_REFUNDED',
        actor: 'system', actorRole: 'ADMIN',
        details: `${money(total)} returned to buyer`,
        createdAt: escrow.refundedAt,
      });
    }
    writeBlock('ESCROW', escrow.id, JSON.stringify({ orderId: o.id, amount: total, status: escrowStatus }), o.buyerId);

    // --- shipment ---
    const shipStatus = SHIPMENT_FOR[o.status];
    if (shipStatus) {
      db.shipments.push({
        id: `SHP-${o.id}`, orderId: o.id,
        pickupLocation: from, deliveryLocation: to,
        status: shipStatus,
        estimatedDelivery: addDays(o.placed, o.daysOut),
        actualDelivery: deliveredAt,
      });
    }

    // --- traceability chain ---
    const batchId = `TB-${o.id}`;
    const cropTag = produce.cropName.slice(0, 3).toUpperCase();
    db.traceBatches.push({
      id: batchId,
      batchCode: `KNX-${cropTag}-2026-${o.id.slice(-4)}`,
      produceId: produce.id,
      farmerId: produce.farmerId,
      fpoId: produce.fpoId,
      orderId: o.id,
      harvestDate: produce.harvestDate,
      origin: from,
      destination: to,
      qualityId: `QA-${produce.id}`,
    });
    const events: Array<[TraceEvent, string, string]> = [
      ['HARVESTED', from, `Harvested at ${sellerNameStr}'s ${produce.cropName} plot`],
      ['QUALITY_CHECKED', from, `AI scan passed: Grade ${produce.qualityGrade} (${produce.qualityScore}/100)`],
    ];
    if (isFpo) events.push(['AGGREGATED', from, `Pooled into ${produce.fpoId} aggregation lot`]);
    events.push(['LISTED', 'KisanNexus marketplace', `Listed at ${money(produce.expectedPrice)}/quintal`]);
    if (stages.includes('ACCEPTED')) events.push(['ORDERED', 'KisanNexus marketplace', `Ordered by ${buyerName.get(o.buyerId)}`]);
    if (stages.includes('PROCESSING')) events.push(['PACKED', from, 'Graded, sorted and packed for dispatch']);
    if (stages.includes('SHIPPED')) {
      events.push(['PICKED_UP', from, 'Collected by logistics partner']);
      events.push(['IN_TRANSIT', `${from} → ${to}`, 'In transit to destination']);
    }
    if (o.status === 'DELIVERED') events.push(['DELIVERED', to, 'Delivered and signed for']);
    events.forEach(([eventType, location, description], i) => {
      db.traceEvents.push({
        id: `TE-${o.id}-${i + 1}`, batchId, eventType, location,
        timestamp: ts(addDays(o.placed, Math.max(0, i - 2)), 8 + i),
        description,
      });
    });
    writeBlock('BATCH', batchId, JSON.stringify({ batchCode: `KNX-${cropTag}-2026-${o.id.slice(-4)}`, produceId: produce.id }), sellerUserId.get(sellerId) ?? '');

    // --- review on delivered orders ---
    if (o.status === 'DELIVERED' && o.rating) {
      db.reviews.push({
        id: `RVW-${o.id}`, orderId: o.id,
        fromUserId: o.buyerId, toUserId: sellerUserId.get(sellerId) ?? '',
        toRole: isFpo ? 'FPO' : 'FARMER',
        category: 'PRODUCT_QUALITY',
        rating: o.rating,
        comment: o.rating >= 5
          ? `Excellent ${produce.cropName} — grade matched the certificate exactly. Will reorder.`
          : o.rating === 4
            ? `Good ${produce.cropName} lot, minor grading variance on arrival.`
            : `Average ${produce.cropName}. A few bags needed re-sorting before we could shelf them.`,
        createdAt: addDays(o.placed, o.daysOut + 1),
      });
    }
  });

  // ---------------- market prices ----------------
  const MANDIS = [
    { region: 'Pune', mandi: 'Pune APMC' },
    { region: 'Nashik', mandi: 'Nashik APMC' },
    { region: 'Mumbai', mandi: 'Mumbai APMC' },
    { region: 'Bengaluru', mandi: 'Bengaluru APMC' },
  ];
  const basePrice: Record<string, number> = {
    Tomato: 2700, Onion: 2320, Wheat: 2410, Pomegranate: 8250, Potato: 1840,
    Soybean: 4780, Cotton: 7180, Grapes: 6850, Banana: 2080,
  };
  const drift: Record<string, number> = { Pune: 0, Nashik: -1.5, Mumbai: 6.5, Bengaluru: 9 };
  let mpId = 0;
  MANDIS.forEach(({ region, mandi }) => {
    Object.entries(basePrice).forEach(([crop, price]) => {
      mpId += 1;
      const adjusted = Math.round((price * (1 + drift[region] / 100)) / 10) * 10;
      db.marketPrices.push({
        id: `MP-${String(mpId).padStart(3, '0')}`, crop, region, mandi,
        price: adjusted, date: '2026-08-30',
      });
    });
  });

  // ---------------- notifications (per actor) ----------------
  let nId = 0;
  const notify = (userId: string, role: Role, type: NotificationType, message: string, createdAt: string, read = false) => {
    nId += 1;
    db.notifications.push({ id: `N${String(nId).padStart(3, '0')}`, userId, role, type, message, read, createdAt });
  };

  FARMERS.forEach((f) => {
    const mine = db.orders.filter((o) => o.sellerId === f.id);
    const pending = mine.filter((o) => o.status === 'PENDING');
    const delivered = mine.filter((o) => o.status === 'DELIVERED');
    pending.forEach((o) => notify(f.userId, 'FARMER', 'NEW_ORDER', `${buyerName.get(o.buyerId)} placed order ${o.id} — ${money(o.totalAmount)}.`, o.createdAt));
    if (delivered.length) {
      notify(f.userId, 'FARMER', 'PAYMENT_RECEIVED', `Escrow released ${money(delivered.reduce((s, o) => s + o.totalAmount, 0))} across ${delivered.length} delivered orders.`, '2026-08-28');
    }
    notify(f.userId, 'FARMER', 'DEMAND_UP', 'Tomato demand in your region is up 12% week-on-week.', '2026-08-29', true);
    if (f.fpo) notify(f.userId, 'FARMER', 'FARMER_JOINED', `${f.fpo} has opened a new ${CROP_META.C01.name} aggregation pool.`, '2026-08-27', true);
  });
  FPO_LIST.forEach((o) => {
    const mine = db.orders.filter((x) => x.sellerId === o.id);
    mine.filter((x) => x.status === 'PENDING').forEach((x) => notify(o.userId, 'FPO', 'BULK_ORDER', `Bulk order ${x.id} from ${buyerName.get(x.buyerId)} — ${money(x.totalAmount)}.`, x.createdAt));
    notify(o.userId, 'FPO', 'INVENTORY_LOW', 'Potato stock fell below the 2-day dispatch buffer.', '2026-08-30');
    notify(o.userId, 'FPO', 'SUPPLIER_MATCH', '3 open buyer requirements match your current stock.', '2026-08-29');
  });
  BUYERS.forEach((b) => {
    const mine = db.orders.filter((x) => x.buyerId === b.id);
    mine.filter((x) => x.status === 'SHIPPED').forEach((x) => notify(b.id, 'BUYER', 'ORDER_SHIPPED', `Order ${x.id} is in transit.`, '2026-08-29'));
    mine.filter((x) => x.status === 'DELIVERED').slice(0, 1).forEach((x) => notify(b.id, 'BUYER', 'ORDER_DELIVERED', `Order ${x.id} delivered and escrow released.`, x.deliveredAt ?? x.createdAt, true));
    notify(b.id, 'BUYER', 'PRICE_UPDATE', 'Onion mandi price moved down 3% — good window to restock.', '2026-08-30');
    notify(b.id, 'BUYER', 'QUALITY_DONE', 'New quality certificates are available for your saved suppliers.', '2026-08-28', true);
  });

  // ---------------- AI recommendations per role ----------------
  seedRecommendations();

  // ---------------- messages ----------------
  db.messages.push(
    { id: 'MSG-001', fromUserId: 'U-B001', toUserId: 'U-F102', text: 'Hi Samarth — can you hold 400 KG of pomegranate for next week?', createdAt: '2026-08-29', read: false },
    { id: 'MSG-002', fromUserId: 'U-F102', toUserId: 'U-B001', text: 'Yes, I can hold it at ₹8,200/quintal. Shall I raise the listing?', createdAt: '2026-08-29', read: true },
    { id: 'MSG-003', fromUserId: 'U-FPO01', toUserId: 'U-F101', text: 'Rajesh, the tomato pool closes Friday. Please confirm your 1,500 KG.', createdAt: '2026-08-28', read: false },
    { id: 'MSG-004', fromUserId: 'U-B002', toUserId: 'U-FPO01', text: 'Do you have grade-A grapes available for a 1,200 KG repeat order?', createdAt: '2026-08-30', read: false },
  );

  // ---------------- government schemes ----------------
  db.governmentSchemes.push(
    { id: 'S1', name: 'PM-KISAN (Pradhan Mantri Kisan Samman Nidhi)', description: 'Direct income support of ₹6,000/year to all landholding farmer families across the country in three equal installments.', eligibility: 'All landholding farmer families. Tenant or landless farmers are not eligible.', benefits: '₹6,000/year', deadline: 'Rolling application', state: 'All', crop: 'All', targetRole: 'FARMER', requiredDocuments: 'Aadhaar, Land record (7/12 extract), Bank Account details', officialSource: 'pmkisan.gov.in' },
    { id: 'S2', name: 'PMFBY (Pradhan Mantri Fasal Bima Yojana)', description: 'Premium crop insurance coverage against non-preventable natural risks, drought, floods, pests & diseases from sowing to post-harvest.', eligibility: 'All farmers growing notified crops in notified areas including sharecroppers.', benefits: 'Yield protection & financial support for crop loss, premium capped at 2% for Kharif, 1.5% for Rabi.', deadline: 'Decided per crop season', state: 'All', crop: 'All', targetRole: 'FARMER', requiredDocuments: 'Sowing certificate, Land holding papers, Aadhaar, Bank Details', officialSource: 'pmfby.gov.in' },
    { id: 'S3', name: 'PMKSY (Per Drop More Crop - Drip)', description: 'Financial assistance for installing micro-irrigation systems (drip/sprinkler) to improve farm-level water use efficiency.', eligibility: 'All farmers possessing cultivation land. Cooperative societies, FPOs, and NGOs are eligible.', benefits: 'Up to 55% subsidy for small and marginal farmers, 45% for other farmers.', deadline: 'Apply before sowing', state: 'All', crop: 'All', targetRole: 'FARMER', requiredDocuments: 'Water connection proof, 7/12 land extract, soil test report, electricity bill', officialSource: 'pmksy.gov.in' },
    { id: 'S4', name: 'Sub-Mission on Agricultural Mechanization (SMAM)', description: 'Subsidy support for purchasing agricultural machinery and implements like tractors, power tillers, seeders, and rotavators.', eligibility: 'Individual farmers, women farmers, SC/ST, and small/marginal farmers.', benefits: '40% to 50% subsidy on purchase price of approved agricultural implements.', deadline: 'Rolling', state: 'All', crop: 'All', targetRole: 'FARMER', requiredDocuments: 'Land registration record, Aadhaar card, quotation of machine, bank account copy', officialSource: 'agrimachinery.nic.in' },
    { id: 'S5', name: 'National Horticulture Mission (NHM)', description: 'Financial support for establishing new orchards, nursery development, cold storage, and rejuvenation of senile plantations.', eligibility: 'Individual farmers or groups who possess land suitable for horticulture.', benefits: '35% to 50% subsidy on establishment and maintenance cost of horticultural crops.', deadline: 'Rolling', state: 'All', crop: 'All', targetRole: 'FARMER', requiredDocuments: 'Land possession certificate, water test report, project proposal details', officialSource: 'midh.gov.in' },
    { id: 'S6', name: 'Formation and Promotion of FPOs (10,000 FPO Scheme)', description: 'Central sector scheme to form and promote 10,000 new Farmer Producer Organisations with equity grant and credit guarantee support.', eligibility: 'Registered FPOs with a minimum of 300 member farmers, or 100 in hilly and tribal districts.', benefits: 'Equity grant up to ₹18.75 lakh per FPO plus a credit guarantee facility of up to ₹2 crore.', deadline: 'Rolling application via implementing agencies', state: 'All', crop: 'All', targetRole: 'FPO', requiredDocuments: 'FPO registration certificate, member farmer register, audited accounts, business plan', officialSource: 'sfacindia.com' },
    { id: 'S7', name: 'Agriculture Infrastructure Fund (AIF)', description: 'Medium-term debt financing for post-harvest infrastructure such as warehouses, cold storage, sorting and grading units.', eligibility: 'FPOs, farmers, agri-entrepreneurs, cooperatives and private companies.', benefits: '3% interest subvention plus credit guarantee cover on loans up to ₹2 crore.', deadline: 'Rolling', state: 'All', crop: 'All', targetRole: 'FPO', requiredDocuments: 'Project report, land documents, FPO incorporation certificate, bank sanction letter', officialSource: 'agriinfra.dac.gov.in' },
    { id: 'S8', name: 'Credit Guarantee Fund for FPOs', description: 'Collateral-free credit guarantee cover on loans extended to Farmer Producer Organisations by eligible lending institutions.', eligibility: 'FPOs registered under any state or central statute with a satisfactory track record.', benefits: 'Guarantee cover up to 85% of the loan amount, subject to a ceiling of ₹2 crore per FPO.', deadline: 'Rolling', state: 'All', crop: 'All', targetRole: 'FPO', requiredDocuments: 'FPO registration, audited financials, loan application, promoter contribution proof', officialSource: 'sfacindia.com' },
  );

  seedRequirements();
}

// The accounts the app falls back to when nobody is signed in. With several
// farmers in the dataset we pin FARMER to Samarth Patil (U-F102) because that is
// the account the login screen's "quick demo access" button uses, so the
// unauthenticated demo always lands on the same farmer.
export const DEMO_USERS = {
  get FARMER() { return db.users.find((u) => u.id === 'U-F102') ?? db.users.find((u) => u.role === 'FARMER'); },
  get FPO() { return db.users.find((u) => u.id === 'U-FPO01') ?? db.users.find((u) => u.role === 'FPO'); },
  get BUYER() { return db.users.find((u) => u.id === 'U-B001') ?? db.users.find((u) => u.role === 'BUYER'); },
  get ADMIN() { return db.users.find((u) => u.role === 'ADMIN'); },
};

// Test helper: wipe all data (not used in UI).
export async function resetDatabase() {
  hydrating = true;
  await Promise.all(Object.values(TABLE_NAMES).map((t) => (dexie as any)[t].clear()));
  Object.values(TABLE_NAMES).forEach((t) => { (db as any)[t].length = 0; });
  await seed();
  hydrating = false;
  emit();
}

