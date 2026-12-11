// Centralized mock data for KisanNexus Buyer Portal

export type QualityGrade = 'A+' | 'A' | 'B' | 'C';

export interface BuyerProfile {
  company: string;
  contactPerson: string;
  email: string;
  phone: string;
  location: string;
  state: string;
  gstNumber: string;
  businessType: string;
  since: string;
}

export interface RFQ {
  id: string;
  crop: string;
  variety: string;
  quantity: number;
  unit: string;
  qualityRequired: string;
  targetPrice: number;
  deliveryLocation: string;
  deliveryDate: string;
  recurring: boolean;
  packaging: string;
  status: 'OPEN' | 'CLOSED' | 'FULFILLED' | 'EXPIRED';
  responses: number;
  createdAt: string;
  description: string;
}

export interface Offer {
  id: string;
  rfqId: string;
  fpoId: string;
  fpoName: string;
  fpoLocation: string;
  crop: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  quality: string;
  deliveryDate: string;
  matchScore: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'NEGOTIATING';
  notes: string;
  submittedAt: string;
}

export interface Order {
  id: string;
  crop: string;
  variety: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  totalAmount: number;
  fpoName: string;
  fpoLocation: string;
  quality: string;
  deliveryDate: string;
  status: 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'PACKED' | 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
  orderedAt: string;
  trackingId: string;
  paymentStatus: 'PENDING' | 'PAID' | 'ESCROW' | 'REFUNDED';
}

export interface Payment {
  id: string;
  orderId: string;
  transactionId: string;
  fpoName: string;
  crop: string;
  quantity: number;
  amount: number;
  status: 'PENDING' | 'COMPLETED' | 'ESCROW' | 'REFUNDED';
  method: string;
  paidAt: string;
  invoiceAvailable: boolean;
  deliveryStatus: 'PENDING' | 'SHIPPED' | 'DELIVERED' | 'CONFIRMED';
  escrowStatus: 'NONE' | 'HELD' | 'RELEASED' | 'REFUNDED';
  blockchainHash: string;
}

export interface Supplier {
  id: string;
  name: string;
  location: string;
  state: string;
  crops: string[];
  qualityScore: number;
  reliabilityScore: number;
  completedOrders: number;
  avgDeliveryTime: number;
  distance: number;
  favorite: boolean;
  contactPerson: string;
  phone: string;
  since: string;
  description: string;
  image: string;
}

export interface QualityVerification {
  id: string;
  batchId: string;
  crop: string;
  fpoName: string;
  aiScore: number;
  grade: string;
  images: string[];
  parameters: { name: string; value: string; status: 'PASS' | 'WARN' | 'FAIL' }[];
  verifiedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DISPUTED';
  certificateUrl: string;
}

export interface TraceabilityRecord {
  batchId: string;
  crop: string;
  variety: string;
  farmerName: string;
  farmLocation: string;
  fpoName: string;
  harvestDate: string;
  collectionDate: string;
  qualityCheckDate: string;
  storageDate: string;
  transportDate: string;
  deliveryDate: string;
  certifications: string[];
  transactions: { date: string; action: string; actor: string; location: string }[];
}

export interface AIInsight {
  id: string;
  type: 'DEMAND_FORECAST' | 'PRICE_PREDICTION' | 'SUPPLIER_REC' | 'OPPORTUNITY' | 'ALERT' | 'TIMING';
  title: string;
  message: string;
  confidence: number;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  actionable: boolean;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: 'ORDER' | 'PAYMENT' | 'QUALITY' | 'OFFER' | 'SYSTEM' | 'AI';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  actionUrl: string;
}

export const BUYER_PROFILE: BuyerProfile = {
  company: 'FreshRoots Trading',
  contactPerson: 'Rajesh Sharma',
  email: 'procurement@freshrootstrading.in',
  phone: '+91 98765 43210',
  location: 'Mumbai, Maharashtra',
  state: 'Maharashtra',
  gstNumber: '27AABCT1234F1ZH',
  businessType: 'Wholesale Trader & Exporter',
  since: '2019',
};

export const ACTIVE_RFQS: RFQ[] = [
  {
    id: 'RFQ-2026-001',
    crop: 'Tomato',
    variety: 'Hybrid Roma',
    quantity: 5000,
    unit: 'KG',
    qualityRequired: 'A',
    targetPrice: 2800,
    deliveryLocation: 'Mumbai APMC',
    deliveryDate: '2026-09-05',
    recurring: true,
    packaging: '20kg Crates',
    status: 'OPEN',
    responses: 8,
    createdAt: '2026-08-25',
    description: 'Regular weekly supply needed for retail chain. Premium quality required.',
  },
  {
    id: 'RFQ-2026-002',
    crop: 'Onion',
    variety: 'Nashik Red',
    quantity: 8000,
    unit: 'KG',
    qualityRequired: 'A',
    targetPrice: 2100,
    deliveryLocation: 'Navi Mumbai Warehouse',
    deliveryDate: '2026-09-08',
    recurring: true,
    packaging: '25kg Jute Bags',
    status: 'OPEN',
    responses: 12,
    createdAt: '2026-08-24',
    description: 'Bulk requirement for processing unit. Consistent supply needed.',
  },
  {
    id: 'RFQ-2026-003',
    crop: 'Pomegranate',
    variety: 'Bhagwa',
    quantity: 2000,
    unit: 'KG',
    qualityRequired: 'A+',
    targetPrice: 7000,
    deliveryLocation: 'Mumbai APMC',
    deliveryDate: '2026-09-12',
    recurring: false,
    packaging: '5kg Boxes',
    status: 'OPEN',
    responses: 5,
    createdAt: '2026-08-26',
    description: 'Export quality pomegranate needed for Middle East shipment.',
  },
  {
    id: 'RFQ-2026-004',
    crop: 'Potato',
    variety: 'Kufri Jyoti',
    quantity: 10000,
    unit: 'KG',
    qualityRequired: 'B',
    targetPrice: 1800,
    deliveryLocation: 'Thane Cold Storage',
    deliveryDate: '2026-09-10',
    recurring: true,
    packaging: '50kg Bags',
    status: 'OPEN',
    responses: 15,
    createdAt: '2026-08-23',
    description: 'Monthly contract for potato supply to retail outlets.',
  },
  {
    id: 'RFQ-2026-005',
    crop: 'Wheat',
    variety: 'Sharbati',
    quantity: 15000,
    unit: 'KG',
    qualityRequired: 'A',
    targetPrice: 2600,
    deliveryLocation: 'Mumbai Flour Mill',
    deliveryDate: '2026-09-15',
    recurring: false,
    packaging: 'Bulk Loose',
    status: 'OPEN',
    responses: 6,
    createdAt: '2026-08-27',
    description: 'Premium wheat for flour milling. Moisture content below 12%.',
  },
  {
    id: 'RFQ-2026-006',
    crop: 'Grapes',
    variety: 'Thompson Seedless',
    quantity: 3000,
    unit: 'KG',
    qualityRequired: 'A+',
    targetPrice: 4500,
    deliveryLocation: 'Mumbai APMC',
    deliveryDate: '2026-09-18',
    recurring: false,
    packaging: '4.5kg Cartons',
    status: 'OPEN',
    responses: 3,
    createdAt: '2026-08-27',
    description: 'Export quality grapes for European market. Residue-free certification required.',
  },
];

export const INCOMING_OFFERS: Offer[] = [
  {
    id: 'OFF-001',
    rfqId: 'RFQ-2026-001',
    fpoId: 'FPO-101',
    fpoName: 'Kulkarni Farmers Collective',
    fpoLocation: 'Nashik, Maharashtra',
    crop: 'Tomato',
    quantity: 5000,
    unit: 'KG',
    pricePerUnit: 2750,
    quality: 'A',
    deliveryDate: '2026-09-04',
    matchScore: 94,
    status: 'PENDING',
    notes: 'Can supply premium grade from 3 member farms. Cold chain available.',
    submittedAt: '2026-08-26',
  },
  {
    id: 'OFF-002',
    rfqId: 'RFQ-2026-001',
    fpoId: 'FPO-102',
    fpoName: 'Green Valley FPO',
    fpoLocation: 'Pune, Maharashtra',
    crop: 'Tomato',
    quantity: 5000,
    unit: 'KG',
    pricePerUnit: 2680,
    quality: 'A',
    deliveryDate: '2026-09-05',
    matchScore: 89,
    status: 'PENDING',
    notes: 'Organic certified. Slightly lower price due to organic premium.',
    submittedAt: '2026-08-26',
  },
  {
    id: 'OFF-003',
    rfqId: 'RFQ-2026-002',
    fpoId: 'FPO-103',
    fpoName: 'Deccan Agro Producers',
    fpoLocation: 'Ahmednagar, Maharashtra',
    crop: 'Onion',
    quantity: 8000,
    unit: 'KG',
    pricePerUnit: 2050,
    quality: 'A',
    deliveryDate: '2026-09-07',
    matchScore: 91,
    status: 'PENDING',
    notes: 'Large storage facility. Can guarantee consistent quality.',
    submittedAt: '2026-08-25',
  },
  {
    id: 'OFF-004',
    rfqId: 'RFQ-2026-003',
    fpoId: 'FPO-104',
    fpoName: 'Bhagwa Growers Association',
    fpoLocation: 'Solapur, Maharashtra',
    crop: 'Pomegranate',
    quantity: 2000,
    unit: 'KG',
    pricePerUnit: 6900,
    quality: 'A+',
    deliveryDate: '2026-09-11',
    matchScore: 96,
    status: 'PENDING',
    notes: 'Export-certified farm. GlobalGAP certified. Direct from orchard.',
    submittedAt: '2026-08-27',
  },
  {
    id: 'OFF-005',
    rfqId: 'RFQ-2026-004',
    fpoId: 'FPO-105',
    fpoName: 'Maharashtra Potato Co-op',
    fpoLocation: 'Kolhapur, Maharashtra',
    crop: 'Potato',
    quantity: 10000,
    unit: 'KG',
    pricePerUnit: 1750,
    quality: 'B+',
    deliveryDate: '2026-09-09',
    matchScore: 87,
    status: 'PENDING',
    notes: 'Grade B+ available at competitive rate. Good for processing.',
    submittedAt: '2026-08-26',
  },
];

export const ORDERS: Order[] = [
  {
    id: 'ORD-BR-201',
    crop: 'Tomato',
    variety: 'Hybrid Roma',
    quantity: 5000,
    unit: 'KG',
    pricePerUnit: 2750,
    totalAmount: 1375000,
    fpoName: 'Kulkarni Farmers Collective',
    fpoLocation: 'Nashik',
    quality: 'A',
    deliveryDate: '2026-09-04',
    status: 'DISPATCHED',
    orderedAt: '2026-08-20',
    trackingId: 'TRK-908765',
    paymentStatus: 'ESCROW',
  },
  {
    id: 'ORD-BR-198',
    crop: 'Onion',
    variety: 'Nashik Red',
    quantity: 8000,
    unit: 'KG',
    pricePerUnit: 2050,
    totalAmount: 1640000,
    fpoName: 'Green Valley FPO',
    fpoLocation: 'Pune',
    quality: 'A',
    deliveryDate: '2026-09-08',
    status: 'CONFIRMED',
    orderedAt: '2026-08-18',
    trackingId: 'TRK-908712',
    paymentStatus: 'ESCROW',
  },
  {
    id: 'ORD-BR-195',
    crop: 'Wheat',
    variety: 'Sharbati',
    quantity: 12000,
    unit: 'KG',
    pricePerUnit: 2520,
    totalAmount: 3024000,
    fpoName: 'Nashik Agro Mart',
    fpoLocation: 'Nashik',
    quality: 'A',
    deliveryDate: '2026-08-12',
    status: 'DELIVERED',
    orderedAt: '2026-08-05',
    trackingId: 'TRK-908654',
    paymentStatus: 'PAID',
  },
  {
    id: 'ORD-BR-203',
    crop: 'Pomegranate',
    variety: 'Bhagwa',
    quantity: 2000,
    unit: 'KG',
    pricePerUnit: 6900,
    totalAmount: 1380000,
    fpoName: 'Bhagwa Growers Association',
    fpoLocation: 'Solapur',
    quality: 'A+',
    deliveryDate: '2026-09-11',
    status: 'PENDING',
    orderedAt: '2026-08-25',
    trackingId: 'TRK-908798',
    paymentStatus: 'PENDING',
  },
  {
    id: 'ORD-BR-192',
    crop: 'Potato',
    variety: 'Kufri Jyoti',
    quantity: 6000,
    unit: 'KG',
    pricePerUnit: 1800,
    totalAmount: 1080000,
    fpoName: 'Maharashtra Potato Co-op',
    fpoLocation: 'Kolhapur',
    quality: 'B',
    deliveryDate: '2026-08-08',
    status: 'DELIVERED',
    orderedAt: '2026-08-01',
    trackingId: 'TRK-908621',
    paymentStatus: 'PAID',
  },
  {
    id: 'ORD-BR-189',
    crop: 'Grapes',
    variety: 'Thompson Seedless',
    quantity: 1500,
    unit: 'KG',
    pricePerUnit: 4300,
    totalAmount: 645000,
    fpoName: 'Nashik Grape Growers',
    fpoLocation: 'Nashik',
    quality: 'A+',
    deliveryDate: '2026-08-05',
    status: 'DELIVERED',
    orderedAt: '2026-07-28',
    trackingId: 'TRK-908589',
    paymentStatus: 'PAID',
  },
  {
    id: 'ORD-BR-205',
    crop: 'Tomato',
    variety: 'Desi',
    quantity: 3000,
    unit: 'KG',
    pricePerUnit: 2400,
    totalAmount: 720000,
    fpoName: 'Organic Farmers Collective',
    fpoLocation: 'Satara',
    quality: 'A',
    deliveryDate: '2026-09-15',
    status: 'PROCESSING',
    orderedAt: '2026-08-26',
    trackingId: 'TRK-908812',
    paymentStatus: 'ESCROW',
  },
  {
    id: 'ORD-BR-187',
    crop: 'Soybean',
    variety: 'JS-9304',
    quantity: 5000,
    unit: 'KG',
    pricePerUnit: 4800,
    totalAmount: 2400000,
    fpoName: 'Vidarbha Soybean Co-op',
    fpoLocation: 'Nagpur',
    quality: 'B',
    deliveryDate: '2026-08-02',
    status: 'DELIVERED',
    orderedAt: '2026-07-25',
    trackingId: 'TRK-908567',
    paymentStatus: 'PAID',
  },
  {
    id: 'ORD-BR-207',
    crop: 'Onion',
    variety: 'Bellary Red',
    quantity: 4000,
    unit: 'KG',
    pricePerUnit: 2200,
    totalAmount: 880000,
    fpoName: 'Karnataka Onion FPO',
    fpoLocation: 'Bangalore',
    quality: 'A',
    deliveryDate: '2026-09-20',
    status: 'PACKED',
    orderedAt: '2026-08-27',
    trackingId: 'TRK-908834',
    paymentStatus: 'ESCROW',
  },
  {
    id: 'ORD-BR-184',
    crop: 'Cotton',
    variety: 'Bt Cotton',
    quantity: 2000,
    unit: 'KG',
    pricePerUnit: 7200,
    totalAmount: 1440000,
    fpoName: 'Vidarbha Cotton FPO',
    fpoLocation: 'Yavatmal',
    quality: 'A',
    deliveryDate: '2026-07-28',
    status: 'DELIVERED',
    orderedAt: '2026-07-20',
    trackingId: 'TRK-908545',
    paymentStatus: 'PAID',
  },
  {
    id: 'ORD-BR-209',
    crop: 'Wheat',
    variety: 'Lokwan',
    quantity: 8000,
    unit: 'KG',
    pricePerUnit: 2450,
    totalAmount: 1960000,
    fpoName: 'Marathwada Wheat FPO',
    fpoLocation: 'Beed',
    quality: 'A',
    deliveryDate: '2026-09-22',
    status: 'IN_TRANSIT',
    orderedAt: '2026-08-27',
    trackingId: 'TRK-908856',
    paymentStatus: 'ESCROW',
  },
  {
    id: 'ORD-BR-180',
    crop: 'Rice',
    variety: 'Basmati',
    quantity: 3000,
    unit: 'KG',
    pricePerUnit: 5500,
    totalAmount: 1650000,
    fpoName: 'Punjab Rice Mills',
    fpoLocation: 'Amritsar',
    quality: 'A+',
    deliveryDate: '2026-07-22',
    status: 'CANCELLED',
    orderedAt: '2026-07-15',
    trackingId: 'TRK-908523',
    paymentStatus: 'REFUNDED',
  },
];

export const PAYMENTS: Payment[] = [
  {
    id: 'PAY-BR-001',
    orderId: 'ORD-BR-195',
    transactionId: 'TXN-BR-20260812',
    fpoName: 'Nashik Agro Mart',
    crop: 'Wheat',
    quantity: 12000,
    amount: 3024000,
    status: 'COMPLETED',
    method: 'Bank Transfer',
    paidAt: '2026-08-14',
    invoiceAvailable: true,
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    blockchainHash: '0x7f9e3d2a1b4c6e8f0a2d4b6c8e0f2a4d6b8c0e2f',
  },
  {
    id: 'PAY-BR-002',
    orderId: 'ORD-BR-192',
    transactionId: 'TXN-BR-20260808',
    fpoName: 'Maharashtra Potato Co-op',
    crop: 'Potato',
    quantity: 6000,
    amount: 1080000,
    status: 'COMPLETED',
    method: 'UPI',
    paidAt: '2026-08-10',
    invoiceAvailable: true,
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    blockchainHash: '0x3a5c7e9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c',
  },
  {
    id: 'PAY-BR-003',
    orderId: 'ORD-BR-201',
    transactionId: 'TXN-BR-20260820',
    fpoName: 'Kulkarni Farmers Collective',
    crop: 'Tomato',
    quantity: 5000,
    amount: 1375000,
    status: 'ESCROW',
    method: 'Escrow',
    paidAt: '',
    invoiceAvailable: true,
    deliveryStatus: 'SHIPPED',
    escrowStatus: 'HELD',
    blockchainHash: '0x9b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d',
  },
  {
    id: 'PAY-BR-004',
    orderId: 'ORD-BR-189',
    transactionId: 'TXN-BR-20260805',
    fpoName: 'Nashik Grape Growers',
    crop: 'Grapes',
    quantity: 1500,
    amount: 645000,
    status: 'COMPLETED',
    method: 'Bank Transfer',
    paidAt: '2026-08-07',
    invoiceAvailable: true,
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    blockchainHash: '0x2d4f6a8c0e2b4d6f8a0c2e4b6d8f0a2c4e6b8d0f',
  },
  {
    id: 'PAY-BR-005',
    orderId: 'ORD-BR-203',
    transactionId: '',
    fpoName: 'Bhagwa Growers Association',
    crop: 'Pomegranate',
    quantity: 2000,
    amount: 1380000,
    status: 'PENDING',
    method: 'Pending',
    paidAt: '',
    invoiceAvailable: false,
    deliveryStatus: 'PENDING',
    escrowStatus: 'NONE',
    blockchainHash: '',
  },
  {
    id: 'PAY-BR-006',
    orderId: 'ORD-BR-187',
    transactionId: 'TXN-BR-20260802',
    fpoName: 'Vidarbha Soybean Co-op',
    crop: 'Soybean',
    quantity: 5000,
    amount: 2400000,
    status: 'COMPLETED',
    method: 'Bank Transfer',
    paidAt: '2026-08-04',
    invoiceAvailable: true,
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    blockchainHash: '0x5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c',
  },
  {
    id: 'PAY-BR-007',
    orderId: 'ORD-BR-184',
    transactionId: 'TXN-BR-20260728',
    fpoName: 'Vidarbha Cotton FPO',
    crop: 'Cotton',
    quantity: 2000,
    amount: 1440000,
    status: 'COMPLETED',
    method: 'Bank Transfer',
    paidAt: '2026-07-30',
    invoiceAvailable: true,
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    blockchainHash: '0x8c0e2b4d6f8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e',
  },
  {
    id: 'PAY-BR-008',
    orderId: 'ORD-BR-180',
    transactionId: 'TXN-BR-20260722',
    fpoName: 'Punjab Rice Mills',
    crop: 'Rice',
    quantity: 3000,
    amount: 1650000,
    status: 'REFUNDED',
    method: 'Refund',
    paidAt: '2026-07-25',
    invoiceAvailable: true,
    deliveryStatus: 'PENDING',
    escrowStatus: 'REFUNDED',
    blockchainHash: '0x1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c5e7b9d',
  },
];

export const SUPPLIERS: Supplier[] = [
  {
    id: 'FPO-101',
    name: 'Kulkarni Farmers Collective',
    location: 'Nashik, Maharashtra',
    state: 'Maharashtra',
    crops: ['Tomato', 'Onion', 'Grapes', 'Pomegranate'],
    qualityScore: 94,
    reliabilityScore: 91,
    completedOrders: 47,
    avgDeliveryTime: 1.8,
    distance: 185,
    favorite: true,
    contactPerson: 'Suresh Kulkarni',
    phone: '+91 98765 12345',
    since: '2021',
    description: 'Premium quality FPO specializing in Nashik region fruits and vegetables.',
    image: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-102',
    name: 'Green Valley FPO',
    location: 'Pune, Maharashtra',
    state: 'Maharashtra',
    crops: ['Tomato', 'Onion', 'Potato', 'Carrot'],
    qualityScore: 89,
    reliabilityScore: 93,
    completedOrders: 62,
    avgDeliveryTime: 1.2,
    distance: 165,
    favorite: true,
    contactPerson: 'Meena Joshi',
    phone: '+91 98765 23456',
    since: '2020',
    description: 'Organic certified FPO with strong cold chain infrastructure.',
    image: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-103',
    name: 'Deccan Agro Producers',
    location: 'Ahmednagar, Maharashtra',
    state: 'Maharashtra',
    crops: ['Onion', 'Wheat', 'Jowar', 'Bajra'],
    qualityScore: 87,
    reliabilityScore: 88,
    completedOrders: 38,
    avgDeliveryTime: 2.1,
    distance: 220,
    favorite: false,
    contactPerson: 'Ravi Deshmukh',
    phone: '+91 98765 34567',
    since: '2022',
    description: 'Large-scale grain and onion producer with modern storage.',
    image: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-104',
    name: 'Bhagwa Growers Association',
    location: 'Solapur, Maharashtra',
    state: 'Maharashtra',
    crops: ['Pomegranate', 'Grapes', 'Banana'],
    qualityScore: 96,
    reliabilityScore: 95,
    completedOrders: 29,
    avgDeliveryTime: 2.5,
    distance: 380,
    favorite: true,
    contactPerson: 'Anil Patil',
    phone: '+91 98765 45678',
    since: '2019',
    description: 'Export-quality pomegranate specialists. GlobalGAP certified.',
    image: 'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-105',
    name: 'Maharashtra Potato Co-op',
    location: 'Kolhapur, Maharashtra',
    state: 'Maharashtra',
    crops: ['Potato', 'Onion', 'Tomato'],
    qualityScore: 82,
    reliabilityScore: 85,
    completedOrders: 55,
    avgDeliveryTime: 1.5,
    distance: 320,
    favorite: false,
    contactPerson: 'Priya Nair',
    phone: '+91 98765 56789',
    since: '2020',
    description: 'Largest potato cooperative in Western Maharashtra.',
    image: 'https://images.unsplash.com/photo-1518977676601-b53f82ber6a4?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-106',
    name: 'Nashik Grape Growers',
    location: 'Nashik, Maharashtra',
    state: 'Maharashtra',
    crops: ['Grapes', 'Pomegranate', 'Tomato'],
    qualityScore: 93,
    reliabilityScore: 90,
    completedOrders: 34,
    avgDeliveryTime: 1.9,
    distance: 175,
    favorite: true,
    contactPerson: 'Vijay Shinde',
    phone: '+91 98765 67890',
    since: '2018',
    description: 'Premium grape exporter. European market certified.',
    image: 'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-107',
    name: 'Vidarbha Soybean Co-op',
    location: 'Nagpur, Maharashtra',
    state: 'Maharashtra',
    crops: ['Soybean', 'Cotton', 'Tur'],
    qualityScore: 84,
    reliabilityScore: 87,
    completedOrders: 41,
    avgDeliveryTime: 2.8,
    distance: 720,
    favorite: false,
    contactPerson: 'Sunil Meshram',
    phone: '+91 98765 78901',
    since: '2021',
    description: 'Major soybean and cotton producer in Vidarbha region.',
    image: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'FPO-108',
    name: 'Organic Farmers Collective',
    location: 'Satara, Maharashtra',
    state: 'Maharashtra',
    crops: ['Tomato', 'Capsicum', 'Cucumber', 'Lettuce'],
    qualityScore: 91,
    reliabilityScore: 86,
    completedOrders: 22,
    avgDeliveryTime: 2.0,
    distance: 240,
    favorite: false,
    contactPerson: 'Kavita Gaikwad',
    phone: '+91 98765 89012',
    since: '2022',
    description: 'Certified organic vegetables. NPOP and PGS-India certified.',
    image: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=400&q=80',
  },
];

export const QUALITY_VERIFICATIONS: QualityVerification[] = [
  {
    id: 'QV-001',
    batchId: 'BATCH-NK-2026-0891',
    crop: 'Tomato',
    fpoName: 'Kulkarni Farmers Collective',
    aiScore: 92,
    grade: 'A',
    images: [
      'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?auto=format&fit=crop&w=400&q=80',
      'https://images.unsplash.com/photo-1546470427-0d4db154ceb8?auto=format&fit=crop&w=400&q=80',
    ],
    parameters: [
      { name: 'Color Uniformity', value: '95%', status: 'PASS' },
      { name: 'Size Grade', value: 'Medium-Large', status: 'PASS' },
      { name: 'Defect Rate', value: '2.1%', status: 'PASS' },
      { name: 'Brix (Sweetness)', value: '4.8', status: 'PASS' },
      { name: 'Firmness', value: 'Good', status: 'PASS' },
      { name: 'Pesticide Residue', value: 'ND', status: 'PASS' },
    ],
    verifiedAt: '2026-08-26',
    status: 'APPROVED',
    certificateUrl: '/certificates/BATCH-NK-2026-0891.pdf',
  },
  {
    id: 'QV-002',
    batchId: 'BATCH-SL-2026-0456',
    crop: 'Pomegranate',
    fpoName: 'Bhagwa Growers Association',
    aiScore: 96,
    grade: 'A+',
    images: [
      'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=400&q=80',
    ],
    parameters: [
      { name: 'Color Development', value: '98%', status: 'PASS' },
      { name: 'Weight Avg', value: '285g', status: 'PASS' },
      { name: 'Aril Color', value: 'Deep Red', status: 'PASS' },
      { name: 'TSS', value: '16.2%', status: 'PASS' },
      { name: 'Defect Rate', value: '0.8%', status: 'PASS' },
      { name: 'Export Compliance', value: 'Yes', status: 'PASS' },
    ],
    verifiedAt: '2026-08-27',
    status: 'APPROVED',
    certificateUrl: '/certificates/BATCH-SL-2026-0456.pdf',
  },
  {
    id: 'QV-003',
    batchId: 'BATCH-PN-2026-1123',
    crop: 'Onion',
    fpoName: 'Green Valley FPO',
    aiScore: 78,
    grade: 'B',
    images: [
      'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=400&q=80',
    ],
    parameters: [
      { name: 'Skin Quality', value: 'Good', status: 'PASS' },
      { name: 'Size Uniformity', value: '82%', status: 'WARN' },
      { name: 'Sprouting', value: '1.2%', status: 'WARN' },
      { name: 'Moisture', value: '68%', status: 'PASS' },
      { name: 'Disease', value: 'None', status: 'PASS' },
      { name: 'Storage Life', value: '45 days', status: 'PASS' },
    ],
    verifiedAt: '2026-08-25',
    status: 'PENDING',
    certificateUrl: '',
  },
  {
    id: 'QV-004',
    batchId: 'BATCH-NK-2026-0756',
    crop: 'Grapes',
    fpoName: 'Nashik Grape Growers',
    aiScore: 88,
    grade: 'A',
    images: [
      'https://images.unsplash.com/photo-1537640538966-79f369143f8f?auto=format&fit=crop&w=400&q=80',
    ],
    parameters: [
      { name: 'Bunch Weight', value: '420g', status: 'PASS' },
      { name: 'Berry Size', value: '18mm', status: 'PASS' },
      { name: 'Color', value: 'Green-Yellow', status: 'PASS' },
      { name: 'Sugar Content', value: '18 Brix', status: 'PASS' },
      { name: 'Shattering', value: '3%', status: 'WARN' },
      { name: 'MRL Compliance', value: 'Within Limits', status: 'PASS' },
    ],
    verifiedAt: '2026-08-24',
    status: 'APPROVED',
    certificateUrl: '/certificates/BATCH-NK-2026-0756.pdf',
  },
];

export const TRACEABILITY_RECORDS: TraceabilityRecord[] = [
  {
    batchId: 'BATCH-NK-2026-0891',
    crop: 'Tomato',
    variety: 'Hybrid Roma',
    farmerName: 'Suresh Kulkarni',
    farmLocation: 'Nashik, Maharashtra (19.9975°N, 73.7898°E)',
    fpoName: 'Kulkarni Farmers Collective',
    harvestDate: '2026-08-24',
    collectionDate: '2026-08-25',
    qualityCheckDate: '2026-08-26',
    storageDate: '2026-08-26',
    transportDate: '2026-08-28',
    deliveryDate: '2026-08-29',
    certifications: ['IndiaGAP', 'FSSAI', 'Pesticide-Free'],
    transactions: [
      { date: '2026-08-24', action: 'Harvested', actor: 'Suresh Kulkarni', location: 'Nashik Farm' },
      { date: '2026-08-25', action: 'Collected at Center', actor: 'FPO Collection Team', location: 'Nashik Collection Center' },
      { date: '2026-08-25', action: 'Grading & Sorting', actor: 'QC Team', location: 'Nashik Collection Center' },
      { date: '2026-08-26', action: 'Quality Verified', actor: 'AI Quality System', location: 'Nashik Lab' },
      { date: '2026-08-26', action: 'Cold Storage', actor: 'Warehouse Team', location: 'Nashik Cold Storage' },
      { date: '2026-08-28', action: 'Dispatched', actor: 'Logistics', location: 'Nashik Hub' },
      { date: '2026-08-29', action: 'Delivered', actor: 'Transport Co.', location: 'Mumbai APMC' },
    ],
  },
  {
    batchId: 'BATCH-SL-2026-0456',
    crop: 'Pomegranate',
    variety: 'Bhagwa',
    farmerName: 'Anil Patil',
    farmLocation: 'Solapur, Maharashtra (17.6599°N, 75.9064°E)',
    fpoName: 'Bhagwa Growers Association',
    harvestDate: '2026-08-22',
    collectionDate: '2026-08-23',
    qualityCheckDate: '2026-08-24',
    storageDate: '2026-08-24',
    transportDate: '2026-08-26',
    deliveryDate: '2026-08-27',
    certifications: ['GlobalGAP', 'FSSAI', 'Organic India', 'Export Certified'],
    transactions: [
      { date: '2026-08-22', action: 'Harvested', actor: 'Anil Patil', location: 'Solapur Farm' },
      { date: '2026-08-23', action: 'Collected at Center', actor: 'FPO Collection Team', location: 'Solapur Collection Center' },
      { date: '2026-08-23', action: 'Pre-cooling', actor: 'Cold Chain Team', location: 'Solapur Packhouse' },
      { date: '2026-08-24', action: 'Quality Verified', actor: 'AI Quality System', location: 'Solapur Lab' },
      { date: '2026-08-24', action: 'Export Grading', actor: 'Export QC', location: 'Solapur Packhouse' },
      { date: '2026-08-26', action: 'Dispatched', actor: 'Export Logistics', location: 'Solapur Hub' },
      { date: '2026-08-27', action: 'Delivered', actor: 'Cold Chain Transport', location: 'Mumbai APMC' },
    ],
  },
];

export const AI_INSIGHTS: AIInsight[] = [
  {
    id: 'AI-001',
    type: 'DEMAND_FORECAST',
    title: 'Tomato Demand Surge Expected',
    message: 'Tomato demand is projected to increase by 18% over the next 2 weeks due to festival season. Current prices are ₹2,750/q — expected to reach ₹3,100/q by Sept 10.',
    confidence: 87,
    impact: 'HIGH',
    actionable: true,
    createdAt: '2026-08-27',
  },
  {
    id: 'AI-002',
    type: 'PRICE_PREDICTION',
    title: 'Onion Prices to Stabilize',
    message: 'Onion prices have been volatile. AI predicts stabilization at ₹2,000-2,200/q range over the next month as new arrivals increase from Karnataka.',
    confidence: 79,
    impact: 'MEDIUM',
    actionable: true,
    createdAt: '2026-08-27',
  },
  {
    id: 'AI-003',
    type: 'SUPPLIER_REC',
    title: 'New High-Quality Supplier Available',
    message: 'Solapur Organic FPO has joined the platform with 95% quality score. They specialize in export-grade vegetables and offer competitive pricing.',
    confidence: 92,
    impact: 'MEDIUM',
    actionable: true,
    createdAt: '2026-08-26',
  },
  {
    id: 'AI-004',
    type: 'OPPORTUNITY',
    title: 'Bulk Wheat Purchase Window',
    message: 'Wheat prices are at seasonal low of ₹2,450/q. Historical data suggests 12% price increase expected post-September. Consider bulk procurement now.',
    confidence: 84,
    impact: 'HIGH',
    actionable: true,
    createdAt: '2026-08-27',
  },
  {
    id: 'AI-005',
    type: 'ALERT',
    title: 'Supply Shortage Warning: Grapes',
    message: 'Grape supply from Nashik region expected to drop 25% due to unseasonal rains. Secure your requirements for next month at current rates.',
    confidence: 76,
    impact: 'HIGH',
    actionable: true,
    createdAt: '2026-08-26',
  },
  {
    id: 'AI-006',
    type: 'TIMING',
    title: 'Best Time to Purchase Pomegranate',
    message: 'Pomegranate prices typically drop 8-10% in late September as peak harvest begins. Consider delaying non-urgent orders for better rates.',
    confidence: 81,
    impact: 'MEDIUM',
    actionable: true,
    createdAt: '2026-08-27',
  },
];

export const NOTIFICATIONS: Notification[] = [
  {
    id: 'NOTIF-001',
    type: 'OFFER',
    title: 'New Offer Received',
    message: 'Kulkarni Farmers Collective submitted an offer for your Tomato RFQ (5000kg @ ₹2,750/q)',
    read: false,
    createdAt: '2026-08-27 10:30',
    actionUrl: '/buyer/requirements',
  },
  {
    id: 'NOTIF-002',
    type: 'ORDER',
    title: 'Order Dispatched',
    message: 'ORD-BR-201 (Tomato 5T) has been dispatched from Nashik. Expected delivery: Sept 4.',
    read: false,
    createdAt: '2026-08-27 09:15',
    actionUrl: '/buyer/orders',
  },
  {
    id: 'NOTIF-003',
    type: 'QUALITY',
    title: 'Quality Verification Complete',
    message: 'Batch BATCH-NK-2026-0891 (Tomato) verified with Grade A, AI Score 92/100.',
    read: false,
    createdAt: '2026-08-26 16:45',
    actionUrl: '/buyer/quality',
  },
  {
    id: 'NOTIF-004',
    type: 'PAYMENT',
    title: 'Payment Released',
    message: '₹30,24,000 released to Nashik Agro Mart for ORD-BR-195 (Wheat delivery confirmed).',
    read: true,
    createdAt: '2026-08-26 14:20',
    actionUrl: '/buyer/payments',
  },
  {
    id: 'NOTIF-005',
    type: 'AI',
    title: 'Price Alert Triggered',
    message: 'Onion prices in Pune mandi dropped below your alert threshold of ₹2,100/q.',
    read: true,
    createdAt: '2026-08-26 11:00',
    actionUrl: '/buyer/insights',
  },
  {
    id: 'NOTIF-006',
    type: 'SYSTEM',
    title: 'New Supplier Onboarded',
    message: 'Solapur Organic FPO is now available on the platform with premium quality produce.',
    read: true,
    createdAt: '2026-08-25 15:30',
    actionUrl: '/buyer/suppliers',
  },
];

export const MONTHLY_SPEND = [
  { month: 'Jan', amount: 1850000, orders: 8 },
  { month: 'Feb', amount: 1620000, orders: 7 },
  { month: 'Mar', amount: 2100000, orders: 10 },
  { month: 'Apr', amount: 1950000, orders: 9 },
  { month: 'May', amount: 2350000, orders: 11 },
  { month: 'Jun', amount: 2180000, orders: 10 },
  { month: 'Jul', amount: 2520000, orders: 12 },
  { month: 'Aug', amount: 2240000, orders: 11 },
];

export const MARKET_SNAPSHOT = [
  { crop: 'Tomato', price: 2750, change: 3.2, unit: 'q', trend: 'up' },
  { crop: 'Onion', price: 2050, change: -1.4, unit: 'q', trend: 'down' },
  { crop: 'Wheat', price: 2520, change: 0.8, unit: 'q', trend: 'up' },
  { crop: 'Pomegranate', price: 6900, change: 2.1, unit: 'q', trend: 'up' },
  { crop: 'Potato', price: 1800, change: -0.5, unit: 'q', trend: 'down' },
  { crop: 'Grapes', price: 4300, change: 4.6, unit: 'q', trend: 'up' },
];

export const PROCUREMENT_CATEGORIES = [
  { category: 'Vegetables', percentage: 42, amount: 940800, color: '#3b82f6' },
  { category: 'Fruits', percentage: 28, amount: 627200, color: '#8b5cf6' },
  { category: 'Grains', percentage: 18, amount: 403200, color: '#10b981' },
  { category: 'Others', percentage: 12, amount: 268800, color: '#f59e0b' },
];

export const SUPPLIER_PERFORMANCE = [
  { month: 'Mar', quality: 88, delivery: 90, price: 85 },
  { month: 'Apr', quality: 90, delivery: 88, price: 87 },
  { month: 'May', quality: 91, delivery: 92, price: 86 },
  { month: 'Jun', quality: 89, delivery: 91, price: 88 },
  { month: 'Jul', quality: 93, delivery: 93, price: 87 },
  { month: 'Aug', quality: 94, delivery: 91, price: 89 },
];
