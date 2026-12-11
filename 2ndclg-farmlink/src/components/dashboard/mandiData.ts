// Centralized Live Mandi mock data for KisanNexus

export interface Commodity {
  id: string;
  name: string;
  variety: string;
  unit: string;
  icon: string;
}

export interface MandiPrice {
  mandiId: string;
  mandiName: string;
  location: string;
  state: string;
  modalPrice: number;
  minPrice: number;
  maxPrice: number;
  prevClose: number;
  arrival: number;
  arrivalUnit: string;
  reportedAt: string;
  distance: number;
  facilities: string[];
}

export interface Mandi {
  id: string;
  name: string;
  location: string;
  state: string;
  distance: number;
  facilities: string[];
}

export interface PricePoint {
  date: string;
  modal: number;
  min: number;
  max: number;
  arrivals: number;
}

export interface MarketForecast {
  commodityId: string;
  currentPrice: number;
  range7d: [number, number];
  expectedChange: number;
  confidence: number;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  explanation: string;
  recommendation: string;
  demand: number;
  supply: number;
  momentum: number;
}

export interface PriceAlert {
  id: string;
  commodityId: string;
  commodityName: string;
  targetPrice: number;
  condition: 'ABOVE' | 'BELOW';
  active: boolean;
  createdAt: string;
}

export interface MarketNews {
  id: string;
  message: string;
  impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  time: string;
  source: string;
}

export const COMMODITIES: Commodity[] = [
  { id: 'tomato', name: 'Tomato', variety: 'Hybrid', unit: 'quintal', icon: '🍅' },
  { id: 'onion', name: 'Onion', variety: 'Nashik Red', unit: 'quintal', icon: '🧅' },
  { id: 'wheat', name: 'Wheat', variety: 'Sharbati', unit: 'quintal', icon: '🌾' },
  { id: 'pomegranate', name: 'Pomegranate', variety: 'Bhagwa', unit: 'quintal', icon: '🍎' },
  { id: 'potato', name: 'Potato', variety: 'Kufri Jyoti', unit: 'quintal', icon: '🥔' },
  { id: 'soybean', name: 'Soybean', variety: 'JS-9304', unit: 'quintal', icon: '🫘' },
  { id: 'cotton', name: 'Cotton', variety: 'Bt Cotton', unit: 'quintal', icon: '☁️' },
  { id: 'grapes', name: 'Grapes', variety: 'Thompson Seedless', unit: 'quintal', icon: '🍇' },
];

export const MANDIS: Mandi[] = [
  { id: 'pune', name: 'Pune APMC', location: 'Pune', state: 'Maharashtra', distance: 0, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing'] },
  { id: 'nashik', name: 'Nashik APMC', location: 'Nashik', state: 'Maharashtra', distance: 165, facilities: ['Storage', 'Grading', 'Packing'] },
  { id: 'mumbai', name: 'Mumbai APMC', location: 'Mumbai', state: 'Maharashtra', distance: 170, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing', 'Export'] },
  { id: 'ahmednagar', name: 'Ahmednagar APMC', location: 'Ahmednagar', state: 'Maharashtra', distance: 120, facilities: ['Storage', 'Grading'] },
  { id: 'sangli', name: 'Sangli APMC', location: 'Sangli', state: 'Maharashtra', distance: 210, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing'] },
  { id: 'solapur', name: 'Solapur APMC', location: 'Solapur', state: 'Maharashtra', distance: 250, facilities: ['Storage', 'Grading', 'Packing'] },
];

export const getMandiPrices = (commodityId: string): MandiPrice[] => {
  const basePrices: Record<string, number> = {
    tomato: 2780, onion: 2350, wheat: 2520, pomegranate: 7200,
    potato: 1850, soybean: 4620, cotton: 7100, grapes: 4300,
  };
  const base = basePrices[commodityId] || 2500;
  return [
    { mandiId: 'pune', mandiName: 'Pune APMC', location: 'Pune', state: 'Maharashtra', modalPrice: base, minPrice: Math.round(base * 0.95), maxPrice: Math.round(base * 1.02), prevClose: Math.round(base * 0.96), arrival: 1248, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 14:42', distance: 0, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing'] },
    { mandiId: 'mumbai', mandiName: 'Mumbai APMC', location: 'Mumbai', state: 'Maharashtra', modalPrice: Math.round(base * 1.025), minPrice: Math.round(base * 0.97), maxPrice: Math.round(base * 1.05), prevClose: Math.round(base * 0.97), arrival: 640, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 14:30', distance: 170, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing', 'Export'] },
    { mandiId: 'sangli', mandiName: 'Sangli APMC', location: 'Sangli', state: 'Maharashtra', modalPrice: Math.round(base * 1.01), minPrice: Math.round(base * 0.96), maxPrice: Math.round(base * 1.03), prevClose: Math.round(base * 0.97), arrival: 780, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 14:15', distance: 210, facilities: ['Storage', 'Cold Storage', 'Grading', 'Packing'] },
    { mandiId: 'nashik', mandiName: 'Nashik APMC', location: 'Nashik', state: 'Maharashtra', modalPrice: Math.round(base * 0.978), minPrice: Math.round(base * 0.93), maxPrice: Math.round(base * 1.01), prevClose: Math.round(base * 0.95), arrival: 920, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 14:00', distance: 165, facilities: ['Storage', 'Grading', 'Packing'] },
    { mandiId: 'ahmednagar', mandiName: 'Ahmednagar APMC', location: 'Ahmednagar', state: 'Maharashtra', modalPrice: Math.round(base * 0.968), minPrice: Math.round(base * 0.92), maxPrice: Math.round(base * 0.99), prevClose: Math.round(base * 0.95), arrival: 1120, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 13:45', distance: 120, facilities: ['Storage', 'Grading'] },
    { mandiId: 'solapur', mandiName: 'Solapur APMC', location: 'Solapur', state: 'Maharashtra', modalPrice: Math.round(base * 0.99), minPrice: Math.round(base * 0.94), maxPrice: Math.round(base * 1.01), prevClose: Math.round(base * 0.96), arrival: 560, arrivalUnit: 'tonnes', reportedAt: '2026-08-27 13:30', distance: 250, facilities: ['Storage', 'Grading', 'Packing'] },
  ];
};

export const generatePriceHistory = (commodityId: string, days: number): PricePoint[] => {
  const basePrices: Record<string, number> = {
    tomato: 2780, onion: 2350, wheat: 2520, pomegranate: 7200,
    potato: 1850, soybean: 4620, cotton: 7100, grapes: 4300,
  };
  const base = basePrices[commodityId] || 2500;
  const data: PricePoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const variance = (Math.random() - 0.45) * base * 0.08;
    const modal = Math.round(base + variance);
    data.push({
      date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      modal,
      min: Math.round(modal * (0.92 + Math.random() * 0.04)),
      max: Math.round(modal * (1.0 + Math.random() * 0.04)),
      arrivals: Math.round(800 + Math.random() * 800),
    });
  }
  return data;
};

export const FORECASTS: Record<string, MarketForecast> = {
  tomato: { commodityId: 'tomato', currentPrice: 2780, range7d: [2820, 2950], expectedChange: 5.8, confidence: 87, sentiment: 'BULLISH', explanation: 'Market arrivals have decreased by 14% while demand has increased. Prices may remain strong over the next 5–7 days.', recommendation: 'Consider selling 40–60% now and holding the remaining quantity for the next 3–5 days.', demand: 82, supply: 51, momentum: 79 },
  onion: { commodityId: 'onion', currentPrice: 2350, range7d: [2380, 2480], expectedChange: 3.2, confidence: 79, sentiment: 'BULLISH', explanation: 'Steady demand from wholesale markets. Arrivals stable.', recommendation: 'Good time to sell. Prices expected to remain stable to slightly upward.', demand: 68, supply: 62, momentum: 65 },
  wheat: { commodityId: 'wheat', currentPrice: 2520, range7d: [2490, 2550], expectedChange: -0.8, confidence: 72, sentiment: 'NEUTRAL', explanation: 'Government procurement active. Prices supported by MSP.', recommendation: 'Hold if storage available. Prices unlikely to drop significantly.', demand: 55, supply: 58, momentum: 48 },
  pomegranate: { commodityId: 'pomegranate', currentPrice: 7200, range7d: [7500, 7900], expectedChange: 8.4, confidence: 83, sentiment: 'BULLISH', explanation: 'Export demand strong. Domestic supply limited due to off-season.', recommendation: 'Excellent time to sell. Premium prices expected to continue.', demand: 88, supply: 35, momentum: 85 },
  potato: { commodityId: 'potato', currentPrice: 1850, range7d: [1800, 1880], expectedChange: -2.1, confidence: 74, sentiment: 'BEARISH', explanation: 'Arrivals increasing from cold storage release. Demand steady.', recommendation: 'Sell now if holding. Prices may soften further over next week.', demand: 52, supply: 71, momentum: 38 },
  soybean: { commodityId: 'soybean', currentPrice: 4620, range7d: [4650, 4750], expectedChange: 1.3, confidence: 68, sentiment: 'NEUTRAL', explanation: 'Crushing demand steady. Export orders moderate.', recommendation: 'Market stable. Sell based on your cash flow needs.', demand: 60, supply: 58, momentum: 55 },
  cotton: { commodityId: 'cotton', currentPrice: 7100, range7d: [7050, 7200], expectedChange: 0.5, confidence: 65, sentiment: 'NEUTRAL', explanation: 'Cotton board procurement active. Mill demand moderate.', recommendation: 'Hold for now. Prices expected to remain range-bound.', demand: 55, supply: 52, momentum: 50 },
  grapes: { commodityId: 'grapes', currentPrice: 4300, range7d:  [4400, 4600], expectedChange: 4.5, confidence: 76, sentiment: 'BULLISH', explanation: 'Export demand picking up. Quality produce fetching premium.', recommendation: 'Sell premium grade now. Standard grade may gain further.', demand: 75, supply: 48, momentum: 72 },
};

export const INITIAL_ALERTS: PriceAlert[] = [
  { id: 'AL1', commodityId: 'tomato', commodityName: 'Tomato', targetPrice: 3000, condition: 'ABOVE', active: true, createdAt: '2026-08-20' },
  { id: 'AL2', commodityId: 'onion', commodityName: 'Onion', targetPrice: 2500, condition: 'ABOVE', active: true, createdAt: '2026-08-18' },
];

export const MARKET_NEWS: MarketNews[] = [
  { id: 'N1', message: 'Tomato arrivals in Pune decreased 14% today.', impact: 'POSITIVE', time: '2:30 PM', source: 'APMC Pune' },
  { id: 'N2', message: 'Demand from Mumbai wholesale markets increased.', impact: 'POSITIVE', time: '1:15 PM', source: 'Market Intelligence' },
  { id: 'N3', message: 'Heavy rainfall expected in major tomato-growing regions.', impact: 'NEGATIVE', time: '11:00 AM', source: 'Weather Dept' },
  { id: 'N4', message: 'Government announces onion procurement at ₹2,200/q MSP.', impact: 'POSITIVE', time: 'Yesterday', source: 'Agri Ministry' },
  { id: 'N5', message: 'Pomegranate export orders up 12% this week.', impact: 'POSITIVE', time: 'Yesterday', source: 'Export Board' },
];

export const FARMER_CROPS = ['tomato', 'onion', 'pomegranate', 'wheat'];

export const TRANSPORT_COST_PER_KM = 8;
