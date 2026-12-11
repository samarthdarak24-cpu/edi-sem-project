// Centralized payment mock data for KisanNexus Payments page

export type PaymentStatus = 'PAID' | 'PENDING' | 'ESCROW' | 'PROCESSING' | 'FAILED' | 'REFUNDED';
export type PaymentMethod = 'UPI' | 'BANK_TRANSFER' | 'ESCROW';

export interface Payment {
  id: string;
  transactionId: string;
  orderId: string;
  buyer: string;
  buyerLocation: string;
  crop: string;
  quantity: number;
  amount: number;
  status: PaymentStatus;
  method: PaymentMethod;
  deliveryStatus: 'PENDING' | 'SHIPPED' | 'DELIVERED' | 'CONFIRMED';
  escrowStatus: 'NONE' | 'HELD' | 'RELEASED' | 'REFUNDED';
  expectedReleaseDate: string;
  paidAt: string;
  createdAt: string;
  platformFee: number;
  netAmount: number;
}

export interface MonthlyEarnings {
  month: string;
  earnings: number;
  completed: number;
  pending: number;
}

export interface ChartDataPoint {
  date: string;
  earnings: number;
  completed: number;
  pending: number;
}

export interface PaymentMethodInfo {
  type: 'UPI' | 'BANK_ACCOUNT';
  identifier: string;
  verified: boolean;
  active: boolean;
  primary: boolean;
}

export interface PaymentAlert {
  id: string;
  message: string;
  type: 'success' | 'warning' | 'info';
  amount?: number;
  orderId?: string;
  date: string;
}

export const PAYMENT_METHODS: PaymentMethodInfo[] = [
  { type: 'BANK_ACCOUNT', identifier: '•••• 4821', verified: true, active: true, primary: true },
  { type: 'UPI', identifier: 'samarth@upi', verified: true, active: true, primary: false },
];

export const PAYMENTS: Payment[] = [
  {
    id: 'PAY001',
    transactionId: 'TXN-FN-20260815',
    orderId: 'ORD-FN-001',
    buyer: 'FreshMart',
    buyerLocation: 'Pune',
    crop: 'Tomato',
    quantity: 500,
    amount: 22800,
    status: 'PAID',
    method: 'UPI',
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    expectedReleaseDate: '2026-08-20',
    paidAt: '2026-08-18',
    createdAt: '2026-08-15',
    platformFee: 456,
    netAmount: 22344,
  },
  {
    id: 'PAY002',
    transactionId: 'TXN-FN-20260822',
    orderId: 'ORD-FN-002',
    buyer: 'GreenBasket',
    buyerLocation: 'Mumbai',
    crop: 'Onion',
    quantity: 800,
    amount: 33000,
    status: 'ESCROW',
    method: 'ESCROW',
    deliveryStatus: 'SHIPPED',
    escrowStatus: 'HELD',
    expectedReleaseDate: '2026-08-29',
    paidAt: '',
    createdAt: '2026-08-22',
    platformFee: 660,
    netAmount: 32340,
  },
  {
    id: 'PAY003',
    transactionId: 'TXN-FN-20260810',
    orderId: 'ORD-FN-003',
    buyer: 'AgroMart',
    buyerLocation: 'Nashik',
    crop: 'Wheat',
    quantity: 2000,
    amount: 52000,
    status: 'PAID',
    method: 'BANK_TRANSFER',
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    expectedReleaseDate: '2026-08-15',
    paidAt: '2026-08-14',
    createdAt: '2026-08-10',
    platformFee: 1040,
    netAmount: 50960,
  },
  {
    id: 'PAY004',
    transactionId: 'TXN-FN-20260825',
    orderId: 'ORD-FN-004',
    buyer: 'FreshMart',
    buyerLocation: 'Pune',
    crop: 'Pomegranate',
    quantity: 300,
    amount: 45000,
    status: 'PENDING',
    method: 'ESCROW',
    deliveryStatus: 'PENDING',
    escrowStatus: 'NONE',
    expectedReleaseDate: '2026-09-05',
    paidAt: '',
    createdAt: '2026-08-25',
    platformFee: 900,
    netAmount: 44100,
  },
  {
    id: 'PAY005',
    transactionId: 'TXN-FN-20260805',
    orderId: 'ORD-FN-005',
    buyer: 'Organic Valley',
    buyerLocation: 'Kolhapur',
    crop: 'Tomato',
    quantity: 600,
    amount: 27000,
    status: 'PAID',
    method: 'UPI',
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    expectedReleaseDate: '2026-08-10',
    paidAt: '2026-08-09',
    createdAt: '2026-08-05',
    platformFee: 540,
    netAmount: 26460,
  },
  {
    id: 'PAY006',
    transactionId: 'TXN-FN-20260828',
    orderId: 'ORD-FN-006',
    buyer: 'GreenBasket',
    buyerLocation: 'Mumbai',
    crop: 'Onion',
    quantity: 1200,
    amount: 48000,
    status: 'PROCESSING',
    method: 'ESCROW',
    deliveryStatus: 'SHIPPED',
    escrowStatus: 'HELD',
    expectedReleaseDate: '2026-09-02',
    paidAt: '',
    createdAt: '2026-08-28',
    platformFee: 960,
    netAmount: 47040,
  },
  {
    id: 'PAY007',
    transactionId: 'TXN-FN-20260720',
    orderId: 'ORD-FN-007',
    buyer: 'AgroMart',
    buyerLocation: 'Nashik',
    crop: 'Wheat',
    quantity: 1500,
    amount: 39000,
    status: 'PAID',
    method: 'BANK_TRANSFER',
    deliveryStatus: 'DELIVERED',
    escrowStatus: 'RELEASED',
    expectedReleaseDate: '2026-07-25',
    paidAt: '2026-07-24',
    createdAt: '2026-07-20',
    platformFee: 780,
    netAmount: 38220,
  },
  {
    id: 'PAY008',
    transactionId: 'TXN-FN-20260715',
    orderId: 'ORD-FN-008',
    buyer: 'FreshMart',
    buyerLocation: 'Pune',
    crop: 'Tomato',
    quantity: 400,
    amount: 18400,
    status: 'REFUNDED',
    method: 'UPI',
    deliveryStatus: 'PENDING',
    escrowStatus: 'REFUNDED',
    expectedReleaseDate: '—',
    paidAt: '',
    createdAt: '2026-07-15',
    platformFee: 0,
    netAmount: 0,
  },
];

export const MONTHLY_EARNINGS: MonthlyEarnings[] = [
  { month: 'Mar', earnings: 85000, completed: 3, pending: 1 },
  { month: 'Apr', earnings: 92000, completed: 4, pending: 0 },
  { month: 'May', earnings: 108000, completed: 5, pending: 2 },
  { month: 'Jun', earnings: 120000, completed: 4, pending: 1 },
  { month: 'Jul', earnings: 158000, completed: 6, pending: 2 },
  { month: 'Aug', earnings: 184500, completed: 5, pending: 3 },
];

export const generateChartData = (period: '7d' | '30d' | '3m' | '1y'): ChartDataPoint[] => {
  const data: ChartDataPoint[] = [];
  const now = new Date();
  let points: number;
  let labelFormat: 'day' | 'month';

  switch (period) {
    case '7d': points = 7; labelFormat = 'day'; break;
    case '30d': points = 30; labelFormat = 'day'; break;
    case '3m': points = 12; labelFormat = 'month'; break;
    case '1y': points = 12; labelFormat = 'month'; break;
  }

  for (let i = points - 1; i >= 0; i--) {
    const d = new Date(now);
    if (period === '7d' || period === '30d') {
      d.setDate(d.getDate() - i);
    } else {
      d.setMonth(d.getMonth() - i);
    }

    const label = labelFormat === 'day'
      ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
      : d.toLocaleDateString('en-IN', { month: 'short' });

    data.push({
      date: label,
      earnings: Math.round(2000 + Math.random() * 8000),
      completed: Math.round(1000 + Math.random() * 5000),
      pending: Math.round(500 + Math.random() * 3000),
    });
  }
  return data;
};

export const PAYMENT_ALERTS: PaymentAlert[] = [
  {
    id: 'ALT001',
    message: '₹22,800 payment received from FreshMart.',
    type: 'success',
    amount: 22800,
    orderId: 'ORD-FN-001',
    date: '2026-08-18',
  },
  {
    id: 'ALT002',
    message: '₹33,000 is currently held in escrow for ORD-FN-002.',
    type: 'warning',
    amount: 33000,
    orderId: 'ORD-FN-002',
    date: '2026-08-22',
  },
  {
    id: 'ALT003',
    message: 'Payment for ORD-FN-002 will be released after delivery confirmation.',
    type: 'info',
    orderId: 'ORD-FN-002',
    date: '2026-08-29',
  },
];

export const PAYMENT_FLOW_STEPS = [
  { label: 'Buyer Places Order', icon: 'ShoppingCart' },
  { label: 'Payment Secured', icon: 'Shield' },
  { label: 'Escrow', icon: 'Lock' },
  { label: 'Produce Delivered', icon: 'Truck' },
  { label: 'Delivery Confirmed', icon: 'CheckCircle' },
  { label: 'Payment Released', icon: 'Banknote' },
  { label: 'Farmer Receives Money', icon: 'Wallet' },
];

export const EARNINGS_BREAKDOWN = {
  grossSales: 205000,
  platformFees: 5500,
  otherCharges: 2000,
  netEarnings: 197500,
};
