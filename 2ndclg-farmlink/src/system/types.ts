// Shared domain types for the Farmilink / KisanNexus connected system.
// The frontend talks to these shapes; the mock layer in ./store.ts implements them
// in-memory so the three dashboards are views of ONE database.

export type Role = 'FARMER' | 'FPO' | 'BUYER' | 'ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: 'ACTIVE' | 'PENDING';
  avatar?: string;
  createdAt: string;
}

export interface FarmerProfile {
  id: string;        // farmer_id
  userId: string;
  code: string;      // e.g. F102
  village: string;
  district: string;
  state: string;
  verificationStatus: 'VERIFIED' | 'PENDING';
  /** Optional profile fields the backend sends and the UI displays. */
  pincode?: string;
  landArea?: number;
  landUnit?: string;
  phone?: string;
}

export interface Farm {
  id: string;
  farmerId: string;
  name?: string;
  location: string;
  latitude: number;
  longitude: number;
  landArea: number;     // acres
  soilType: string;
  irrigationType: string;
}

export interface Fpo {
  id: string;
  userId: string;
  /**
   * The backend's own Fpo/User id, which is what `ProduceListing.farmerId`
   * references. `id` is the seeded fixture id, so a live FPO has to keep both:
   * dropping `backendId` made `resolveSellerName()` miss the row entirely and
   * render a raw cuid in the order tables.
   */
  backendId?: string;
  name: string;
  code: string;
  location: string;
  state: string;
  /** Counters the backend returns on /fpo/profile. */
  listings?: number;
  ordersCount?: number;
  inventoryQuantity?: number;
}

export interface FpoFarmer {
  fpoId: string;
  farmerId: string;
}

export interface Crop {
  id: string;
  name: string;
  category: string;
  /** Named cultivar (e.g. "Sharbati"). The backend sends it; the UI shows it. */
  variety?: string;
  /** Canonical unit for this crop (qtl). */
  unit?: string;
}

export type ListingStatus = 'DRAFT' | 'ACTIVE' | 'RESERVED' | 'SOLD_OUT' | 'EXPIRED' | 'CANCELLED';

export interface ProduceListing {
  id: string;
  farmerId: string;
  fpoId?: string;
  cropId: string;
  cropName: string;
  /** Variety from the joined Crop/listing row — backend sends it, show it. */
  variety?: string;
  quantity: number;
  availableQuantity: number;
  unit: string;
  expectedPrice: number;   // asking price per quintal
  minimumPrice?: number;   // floor price below which the seller will not trade
  location: string;
  harvestDate: string;
  qualityGrade: string;
  qualityScore: number;
  status: ListingStatus;
  images: string[];
  createdAt: string;
  sellerType: 'FARMER' | 'FPO';
  sellerName: string;
  /** Minimum order quantity enforced by the backend. */
  minimumOrderQuantity?: number;
  description?: string;
  /** Free-text area/region the seller listed from. */
  sellerLocation?: string;
  /** Traceability batch minted for this listing (punished drafts may lack one). */
  batchCode?: string;
}

export interface QualityAssessment {
  id: string;
  produceId: string;
  farmerId?: string;
  grade: string;
  // CV image-scan outputs. Auto-certifications raised without an image omit these.
  imageUrl?: string;
  qualityScore?: number;
  color?: string;
  size?: string;
  damage?: string;
  confidence?: number;
  modelVersion?: string;
  crop?: string;
  variety?: string;
  certificateId?: string;
  blockchainHash?: string;
  // Detailed metrics emitted by the automatic quality-certification scan.
  score?: number;
  colorQuality?: number;
  sizeUniformity?: number;
  freshnessScore?: number;
  appearanceScore?: number;
  defects?: string[];
  damagePercent?: number;
  recommendations?: string[];
  producedAt?: string;
}

export type OrderStatus =
  | 'PENDING' | 'PENDING_PAYMENT' | 'PAYMENT_PROCESSING' | 'ESCROW_FUNDED'
  | 'ACCEPTED' | 'CONFIRMED' | 'QUALITY_VERIFIED' | 'PREPARING' | 'PROCESSING'
  | 'PICKUP_SCHEDULED' | 'READY_FOR_DISPATCH' | 'READY_FOR_PICKUP' | 'PACKED'
  | 'SHIPPED' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'BUYER_CONFIRMATION'
  | 'PAYMENT_RELEASED' | 'COMPLETED'
  | 'DISPUTED' | 'UNDER_REVIEW' | 'RESOLVED' | 'CANCELLED' | 'REFUNDED';

export interface OrderItem {
  // id / orderId are server-assigned; demo fixtures omit them.
  id?: string;
  orderId?: string;
  produceId: string;
  produce?: string;
  /** Crop id from the joined Crop row / listing. */
  cropId?: string;
  cropName?: string;
  /** Crop variety from the joined Crop row (e.g. "Sharbati" for wheat). */
  cropVariety?: string;
  quantity: number;
  /** Unit the quantity is expressed in (kg / qtl / tonne). */
  unit?: string;
  price?: number;
  subtotal?: number;
}

export interface Order {
  id: string;
  /** Human-readable reference from the backend (e.g. KNX-208945-02A8). */
  orderNumber?: string;
  buyerId: string;
  buyerName?: string;
  sellerId: string;
  /** Backend farmer profile id attached to the order (FARMER sales). */
  farmerId?: string;
  sellerType: 'FARMER' | 'FPO';
  status: OrderStatus;
  subtotal?: number;
  /** Logistics charged by the backend on top of `subtotal`. */
  transportCost?: number;
  totalAmount: number;
  /** Backend settlement state — distinct from the fulfilment `status`. */
  paymentStatus?: string;
  deliveryLocation: string;
  /** Buyer's requested delivery date, when the backend has one. */
  deliveryDate?: string;
  notes?: string;
  createdAt: string;
  deliveredAt?: string;
  items: OrderItem[];
}

export interface OrderStatusHistory {
  id: string;
  orderId: string;
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export type PaymentStatus = 'PENDING' | 'PROCESSING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface Payment {
  id: string;
  orderId: string;
  /** Human-readable order reference, for the payments table. */
  orderNumber?: string;
  buyerId: string;
  sellerId: string;
  /** Crop the payment covers, resolved from the nested order line. */
  cropName?: string;
  amount: number;
  transactionId: string;
  status: PaymentStatus;
  method: string;
  paidAt?: string;
  createdAt?: string;
}

export interface AggregationBatch {
  id: string;
  batchCode?: string;
  fpoId: string;
  cropId: string;
  cropName: string;
  totalQuantity: number;
  qualityGrade: string;
  status: 'OPEN' | 'LISTED';
  createdAt: string;
}

export interface AggregationItem {
  id: string;
  batchId: string;
  farmerId: string;
  produceId: string;
  quantity: number;
  qualityGrade: string;
}

export interface Inventory {
  fpoId: string;
  cropId: string;
  cropName: string;
  available: number;
  reserved: number;
  sold: number;
  damaged: number;
  avgGrade?: string | number;
  pricePerKg?: number;
  /** Stock value in rupees, as reported by GET /fpo/inventory. */
  value?: number;
  /** Storage hint when the backend provides one (it usually does not). */
  storageLocation?: string;
}

export type ShipmentStatus =
  | 'PENDING' | 'PICKUP_SCHEDULED' | 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED';

export interface Shipment {
  id: string;
  orderId: string;
  pickupLocation: string;
  deliveryLocation: string;
  status: ShipmentStatus;
  estimatedDelivery: string;
  actualDelivery?: string;
}

export type TraceEvent =
  | 'HARVESTED' | 'QUALITY_CHECKED' | 'AGGREGATED' | 'ORDERED' | 'LISTED'
  | 'PACKED' | 'PICKED_UP' | 'IN_TRANSIT' | 'SHIPPED' | 'DELIVERED';

export interface TraceabilityBatch {
  id: string;
  batchCode: string;
  produceId: string;
  cropId?: string;
  quantity?: number;
  unit?: string;
  farmerId: string;
  fpoId?: string;
  orderId?: string;
  harvestDate: string;
  origin: string;
  destination: string;
  qualityId?: string;
  qualityGrade?: string;
}

export interface TraceabilityEvent {
  id: string;
  batchId: string;
  eventType: TraceEvent;
  location: string;
  timestamp: string;
  description: string;
}

export type NotificationType =
  | 'NEW_ORDER' | 'ORDER_ACCEPTED' | 'ORDER_SHIPPED' | 'ORDER_DELIVERED'
  | 'DEMAND_UP' | 'PRICE_UPDATE' | 'QUALITY_DONE' | 'PAYMENT_RECEIVED'
  | 'FARMER_JOINED' | 'BULK_ORDER' | 'INVENTORY_LOW' | 'SUPPLIER_MATCH';

export interface AppNotification {
  id: string;
  userId: string;
  role: Role;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: string;
  linkTo?: string;
}

export interface DemandForecast {
  crop: string;
  region: string;
  currentDemand: number;
  predictedDemand: number;
  percentageChange: number;
  forecastPeriod: string;
  confidence: number;
  history: { day: string; predicted: number }[];
}

export interface PricePrediction {
  crop: string;
  region: string;
  currentPrice: number;
  predictedFairPrice: number;
  minPrice: number;
  maxPrice: number;
  confidence: number;
}

export interface MatchResult {
  supplierName: string;
  supplierType: 'FARMER' | 'FPO';
  score: number;
  distanceKm: number;
  available: number;
  price: number;
}

export type ReviewCategory = 'PRODUCT_QUALITY' | 'ACCURACY' | 'COMMUNICATION' | 'DELIVERY' | 'RELIABILITY';

export interface Review {
  id: string;
  orderId: string;
  fromUserId: string;
  toUserId: string;
  toRole: 'FARMER' | 'FPO' | 'BUYER';
  category: ReviewCategory;
  rating: number;   // 1..5
  comment: string;
  createdAt: string;
}

export type SchemeTarget = 'FARMER' | 'FPO' | 'BUYER' | 'STATE' | 'CROP';

export interface GovernmentScheme {
  id: string;
  name: string;
  description: string;
  eligibility: string;
  benefits: string;
  deadline: string;
  state: string;
  crop: string;
  targetRole: SchemeTarget;
  requiredDocuments: string;
  officialSource: string;
}

export type RecType = 'LIST_NOW' | 'WAIT' | 'BULK' | 'PRICE_HOLD' | 'REGION';

export interface AIRecommendation {
  id: string;
  targetUserId: string;
  targetRole: Role;
  type: RecType;
  crop: string;
  region: string;
  message: string;
  createdAt: string;
}

export interface MarketPrice {
  id: string;
  crop: string;
  region: string;
  mandi: string;
  price: number;
  date: string;
}

export interface Message {
  id: string;
  fromUserId: string;
  toUserId: string;
  text: string;
  createdAt: string;
  read: boolean;
}

// ============================================================================
// ESCROW PAYMENTS — secured funds state machine
// INITIATED → HELD → DELIVERY_VERIFIED → RELEASED
//                                      → REFUNDED
//                    DISPUTED → REFUNDED / RELEASED
// ============================================================================
export type EscrowStatus =
  | 'INITIATED' | 'HELD' | 'DELIVERY_VERIFIED' | 'RELEASED' | 'REFUNDED' | 'DISPUTED';

export type EscrowAction =
  | 'ESCROW_INITIATED' | 'FUNDS_HELD' | 'DELIVERY_VERIFIED'
  | 'FUNDS_RELEASED' | 'FUNDS_REFUNDED' | 'DISPUTE_RAISED';

export interface EscrowAuditLog {
  id: string;
  escrowId: string;
  action: EscrowAction;
  actor: string;         // userId performing the action
  actorRole: Role;
  details: string;
  blockHash?: string;    // hash of the blockchain block written for this transition
  createdAt: string;
}

export interface EscrowTransaction {
  id: string;
  orderId: string;
  paymentId?: string;
  buyerId: string;
  sellerId: string;
  amount: number;
  status: EscrowStatus;
  heldAt?: string;
  deliveryVerifiedAt?: string;
  releasedAt?: string;
  refundedAt?: string;
  refundReason?: string;
  disputeReason?: string;
  createdAt: string;
}

// ============================================================================
// BLOCKCHAIN — immutable SHA-256 hash-chained ledger of supply-chain events
// ============================================================================
export type BlockEntityType =
  | 'BATCH' | 'EVENT' | 'ESCROW' | 'PAYMENT' | 'QUALITY' | 'ORDER';

export interface BlockchainRecord {
  id: string;
  blockNumber: number;
  entityType: BlockEntityType;
  entityId: string;
  data: string;              // JSON-serialized payload that was hashed
  hash: string;              // sha256(previousHash + data + timestamp)
  previousHash: string | null;
  timestamp: string;
  actor?: string;
}

// ============================================================================
// REQUIREMENTS (RFQ) — buyer procurement requests the FPO side can bid on.
// This is the join between the buyer's "Procurement Requirements" screen and
// the FPO's "Procurement Marketplace": both read the same rows.
// ============================================================================
// The UI store normalises the backend lifecycle to a three-state chip
// (see normalizeRequirementStatus in backend-sync.ts), so these are title-case.
export type RequirementStatus = 'Open' | 'Quoted' | 'Closed';

export interface Requirement {
  id: string;                // RFQ-2026-001
  /** Backend cuid. The UI keys on the readable code; API calls need this. */
  backendId?: string;
  buyerId: string;
  buyerName: string;
  buyerLocation: string;
  crop: string;
  variety: string;
  quantity: number;
  unit: string;
  /** Minimum grade the buyer will accept (A+ / A / B). */
  quality: string;
  /** Ceiling price per quintal the buyer is willing to pay. */
  maxPrice: number;
  deliveryDate: string;
  deliveryLocation: string;
  packaging?: string;
  recurring?: boolean;
  description?: string;
  status: RequirementStatus;
  postedDate: string;
}
