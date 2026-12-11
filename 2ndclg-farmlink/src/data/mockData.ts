import { cropImage } from '../system/cropImages';

export interface CropProduct {
  id: string;
  name: string;
  variety: string;
  grade: string;
  location: string;
  state: string;
  district: string;
  quantityAvailable: number; // in KG
  minOrderQuantity: number; // in KG
  pricePerQuintal: number; // in INR
  prevPricePerQuintal?: number;
  expectedPriceRange: [number, number];
  harvestDate: string;
  verified: boolean;
  organic: boolean;
  sellerType: 'Farmer' | 'FPO';
  sellerName: string;
  sellerRating: number;
  sellerReviewsCount: number;
  fpoAffiliated?: string;
  imageUrl: string;
  demandGrowthPercent: number;
  batchId: string;
  description: string;
  qualitySpecs: {
    moisture: string;
    foreignMatter: string;
    shelfLifeDays: number;
    colorGrade: string;
  };
}

export const CROP_PRODUCTS: CropProduct[] = [
  {
    id: 'crop-001',
    name: 'Tomato',
    variety: 'Abhinav Hybrid',
    grade: 'Grade A',
    location: 'Nashik, Maharashtra',
    state: 'Maharashtra',
    district: 'Nashik',
    quantityAvailable: 5000,
    minOrderQuantity: 500,
    pricePerQuintal: 2780,
    prevPricePerQuintal: 2570,
    expectedPriceRange: [2650, 2900],
    harvestDate: '2026-08-22',
    verified: true,
    organic: false,
    sellerType: 'Farmer',
    sellerName: 'Rameshwar Patil',
    sellerRating: 4.9,
    sellerReviewsCount: 38,
    fpoAffiliated: 'Sahyadri Farmers Producer Co.',
    imageUrl: cropImage('tomato', 1000),
    demandGrowthPercent: 18.4,
    batchId: 'KNX-TMT-2026-00124',
    description: 'Fresh farm-picked red firm tomatoes with superior shelf life and high lycopene content. Harvested at optimal maturity with automated grading.',
    qualitySpecs: {
      moisture: '88.5%',
      foreignMatter: '< 0.5%',
      shelfLifeDays: 14,
      colorGrade: 'Deep Red 95%',
    },
  },
  {
    id: 'crop-002',
    name: 'Red Onion',
    variety: 'Garwa Lasalgaon',
    grade: 'Grade A+',
    location: 'Lasalgaon, Nashik',
    state: 'Maharashtra',
    district: 'Nashik',
    quantityAvailable: 18000,
    minOrderQuantity: 2000,
    pricePerQuintal: 3150,
    prevPricePerQuintal: 2980,
    expectedPriceRange: [3050, 3350],
    harvestDate: '2026-08-18',
    verified: true,
    organic: true,
    sellerType: 'FPO',
    sellerName: 'Godavari Agri Producers Co.',
    sellerRating: 4.8,
    sellerReviewsCount: 92,
    imageUrl: cropImage('onion', 1000),
    demandGrowthPercent: 14.2,
    batchId: 'LSG-ONN-2026-00089',
    description: 'Naturally cured export-quality medium to large red onions with thin neck and high dry matter, stored in climate-controlled solar vented structures.',
    qualitySpecs: {
      moisture: '12.0%',
      foreignMatter: '< 0.2%',
      shelfLifeDays: 90,
      colorGrade: 'Crimson Red',
    },
  },
  {
    id: 'crop-003',
    name: 'Wheat',
    variety: 'Sharbati Gold',
    grade: 'Grade Premium',
    location: 'Sehore, Madhya Pradesh',
    state: 'Madhya Pradesh',
    district: 'Sehore',
    quantityAvailable: 25000,
    minOrderQuantity: 5000,
    pricePerQuintal: 3420,
    prevPricePerQuintal: 3340,
    expectedPriceRange: [3350, 3550],
    harvestDate: '2026-08-10',
    verified: true,
    organic: true,
    sellerType: 'Farmer',
    sellerName: 'Digvijay Singh Verma',
    sellerRating: 5.0,
    sellerReviewsCount: 44,
    fpoAffiliated: 'Narmada Valley Krishi Sangh',
    imageUrl: cropImage('wheat', 1000),
    demandGrowthPercent: 9.8,
    batchId: 'MP-WHT-2026-00312',
    description: 'Authentic lustrous golden grain Sharbati wheat grown in black cotton soil without synthetic fertilizers. Rich in dietary fiber and sweet in taste.',
    qualitySpecs: {
      moisture: '10.5%',
      foreignMatter: '< 0.1%',
      shelfLifeDays: 365,
      colorGrade: 'Lustrous Amber',
    },
  },
  {
    id: 'crop-004',
    name: 'Basmati Rice',
    variety: '1121 Pusa Super Fine',
    grade: 'Export Grade',
    location: 'Karnal, Haryana',
    state: 'Haryana',
    district: 'Karnal',
    quantityAvailable: 40000,
    minOrderQuantity: 10000,
    pricePerQuintal: 5800,
    prevPricePerQuintal: 5650,
    expectedPriceRange: [5700, 6100],
    harvestDate: '2026-07-29',
    verified: true,
    organic: false,
    sellerType: 'FPO',
    sellerName: 'Karnal Agri-Tech Producers Union',
    sellerRating: 4.9,
    sellerReviewsCount: 115,
    imageUrl: cropImage('rice', 1000),
    demandGrowthPercent: 22.1,
    batchId: 'HR-RIC-2026-00541',
    description: 'Extra-long slender grain aged Basmati with signature aroma and 2.5x elongation upon cooking. Strict zero-broken grain optical sorting.',
    qualitySpecs: {
      moisture: '11.8%',
      foreignMatter: '< 0.05%',
      shelfLifeDays: 730,
      colorGrade: 'Creamy Pearl',
    },
  },
  {
    id: 'crop-005',
    name: 'Cotton',
    variety: 'Bt Medium Staple (Shankar-6)',
    grade: 'Grade A',
    location: 'Rajkot, Gujarat',
    state: 'Gujarat',
    district: 'Rajkot',
    quantityAvailable: 12000,
    minOrderQuantity: 3000,
    pricePerQuintal: 7200,
    prevPricePerQuintal: 7050,
    expectedPriceRange: [7100, 7450],
    harvestDate: '2026-08-15',
    verified: true,
    organic: false,
    sellerType: 'Farmer',
    sellerName: 'Mansukhbhai Patel',
    sellerRating: 4.7,
    sellerReviewsCount: 29,
    fpoAffiliated: 'Saurashtra White Gold FPO',
    imageUrl: cropImage('cotton', 1000),
    demandGrowthPercent: 11.5,
    batchId: 'GJ-CTN-2026-00219',
    description: 'High micronaire and tensile strength raw cotton bales, clean picked with low trash content, ready for spinning mills and export aggregators.',
    qualitySpecs: {
      moisture: '8.2%',
      foreignMatter: '< 1.8%',
      shelfLifeDays: 365,
      colorGrade: 'Bright White',
    },
  },
  {
    id: 'crop-006',
    name: 'Potato',
    variety: 'Kufri Jyoti Processing',
    grade: 'Grade A',
    location: 'Agra, Uttar Pradesh',
    state: 'Uttar Pradesh',
    district: 'Agra',
    quantityAvailable: 30000,
    minOrderQuantity: 4000,
    pricePerQuintal: 1850,
    prevPricePerQuintal: 1720,
    expectedPriceRange: [1800, 2050],
    harvestDate: '2026-08-20',
    verified: true,
    organic: false,
    sellerType: 'FPO',
    sellerName: 'Brajbhumi Kisan Producer Co.',
    sellerRating: 4.8,
    sellerReviewsCount: 67,
    imageUrl: cropImage('potato', 1000),
    demandGrowthPercent: 16.3,
    batchId: 'UP-POT-2026-00478',
    description: 'Smooth-skinned, shallow-eyed oval potatoes with high solids and low reducing sugars. Ideal for chips, wafers, and institutional catering.',
    qualitySpecs: {
      moisture: '79.2%',
      foreignMatter: '< 0.3%',
      shelfLifeDays: 60,
      colorGrade: 'Pale Yellow',
    },
  },
  {
    id: 'crop-007',
    name: 'Soybean',
    variety: 'JS 335 Non-GMO',
    grade: 'Grade Standard',
    location: 'Indore, Madhya Pradesh',
    state: 'Madhya Pradesh',
    district: 'Indore',
    quantityAvailable: 15000,
    minOrderQuantity: 2500,
    pricePerQuintal: 4650,
    prevPricePerQuintal: 4500,
    expectedPriceRange: [4550, 4850],
    harvestDate: '2026-08-12',
    verified: true,
    organic: true,
    sellerType: 'Farmer',
    sellerName: 'Anand Kulkarni',
    sellerRating: 4.9,
    sellerReviewsCount: 31,
    fpoAffiliated: 'Malwa Organic Producer Cluster',
    imageUrl: cropImage('soybean', 1000),
    demandGrowthPercent: 13.7,
    batchId: 'MP-SOY-2026-00192',
    description: 'High oil yield non-GMO yellow soybeans with excellent seed coat integrity and protein content exceeding 40%.',
    qualitySpecs: {
      moisture: '9.8%',
      foreignMatter: '< 0.5%',
      shelfLifeDays: 365,
      colorGrade: 'Uniform Gold',
    },
  },
  {
    id: 'crop-008',
    name: 'Sugarcane',
    variety: 'Co-0238 Super High Sucrose',
    grade: 'Grade Premium',
    location: 'Kolhapur, Maharashtra',
    state: 'Maharashtra',
    district: 'Kolhapur',
    quantityAvailable: 60000,
    minOrderQuantity: 15000,
    pricePerQuintal: 360, // per quintal (₹3600/ton)
    prevPricePerQuintal: 345,
    expectedPriceRange: [350, 380],
    harvestDate: '2026-08-24',
    verified: true,
    organic: false,
    sellerType: 'FPO',
    sellerName: 'Panchganga Sugarcane Growers Association',
    sellerRating: 4.9,
    sellerReviewsCount: 84,
    imageUrl: cropImage('sugarcane', 1000),
    demandGrowthPercent: 8.4,
    batchId: 'MH-SGC-2026-00632',
    description: 'Fresh cut juicy thick canes with brix level > 21.5% and low fiber percentage, straight from river basin alluvial fields.',
    qualitySpecs: {
      moisture: '72.0%',
      foreignMatter: '< 0.1%',
      shelfLifeDays: 5,
      colorGrade: 'Emerald Green',
    },
  }
];

export const DEMAND_FORECAST_DATA = [
  { day: 'Day 1', historical: 65, actual: 68, predicted: 68, confidenceUpper: 72, confidenceLower: 64 },
  { day: 'Day 3', historical: 67, actual: 70, predicted: 71, confidenceUpper: 75, confidenceLower: 67 },
  { day: 'Day 6', historical: 69, actual: 72, predicted: 74, confidenceUpper: 78, confidenceLower: 70 },
  { day: 'Day 9', historical: 71, actual: 72, predicted: 79, confidenceUpper: 84, confidenceLower: 74 },
  { day: 'Day 12', historical: 70, predicted: 84, confidenceUpper: 89, confidenceLower: 79 },
  { day: 'Day 15', historical: 72, predicted: 88, confidenceUpper: 93, confidenceLower: 83 },
  { day: 'Day 18', historical: 74, predicted: 91, confidenceUpper: 96, confidenceLower: 86 },
];

export const PRICE_TREND_DATA = [
  { month: 'Apr', market: 2200, KisanNexus: 2320, premium: 120 },
  { month: 'May', market: 2350, KisanNexus: 2480, premium: 130 },
  { month: 'Jun', market: 2420, KisanNexus: 2590, premium: 170 },
  { month: 'Jul', market: 2510, KisanNexus: 2680, premium: 170 },
  { month: 'Aug', market: 2650, KisanNexus: 2780, premium: 130 },
  { month: 'Sep (Est)', market: 2720, KisanNexus: 2890, premium: 170 },
];

export const REGIONAL_DEMAND_HEATMAP = [
  { region: 'Mumbai Metro', crop: 'Tomato', index: 94, trend: '+22%', status: 'Critical Shortage' },
  { region: 'Pune Industrial', crop: 'Onion', index: 88, trend: '+17%', status: 'High Demand' },
  { region: 'Delhi NCR', crop: 'Basmati Rice', index: 92, trend: '+19%', status: 'Export Surge' },
  { region: 'Ahmedabad', crop: 'Cotton', index: 85, trend: '+12%', status: 'Stable Growth' },
  { region: 'Bengaluru Urban', crop: 'Potato', index: 79, trend: '+15%', status: 'Processing Demand' },
];

export const TRACEABILITY_BATCH_DETAIL = {
  batchId: 'KNX-TMT-2026-00124',
  productName: 'Grade A Red Hybrid Tomatoes',
  quantity: '5,000 KG',
  harvestDate: 'August 22, 2026 • 06:30 AM IST',
  origin: 'Khed-Nashik Agro Cluster, Maharashtra (18.5204° N, 73.8567° E)',
  steps: [
    {
      id: '01',
      title: 'Farm Origin & Sowing',
      location: 'Plot 4B, Khed Farm, Nashik',
      date: 'May 14, 2026',
      actor: 'Rameshwar Patil (Farmer ID: #FM-7821)',
      status: 'completed',
      detail: 'Soil health verified: pH 6.8, Organic carbon 0.74%. Drip fertigation with bio-pesticide regimen.',
    },
    {
      id: '02',
      title: 'Harvest & Sorting',
      location: 'Farm Packhouse, Nashik',
      date: 'Aug 22, 2026 • 07:00 AM',
      actor: 'Field Quality Lead: S. Joshi',
      status: 'completed',
      detail: 'Automated weight grader & optical color scanner passed. 98.4% uniformity index.',
    },
    {
      id: '03',
      title: 'FPO Aggregation & Cold Pre-cooling',
      location: 'Sahyadri FPO Packhouse Hub',
      date: 'Aug 22, 2026 • 11:30 AM',
      actor: 'FPO Ops Manager: Amit Deshmukh',
      status: 'completed',
      detail: 'Pre-cooled to 12°C in forced air chamber. Batch barcode generated & smart contract sealed.',
    },
    {
      id: '04',
      title: 'Certified Lab Quality Test',
      location: 'NABL Accredited Agri-Testing Lab',
      date: 'Aug 22, 2026 • 04:15 PM',
      actor: 'Chief QA Inspector: Dr. V. Kulkarni',
      status: 'completed',
      detail: 'Zero pesticide residue MRL certificate #Q-9941. Brix sweetness: 5.4, Firmness: 4.8 kg/cm².',
    },
    {
      id: '05',
      title: 'Buyer Matching & Smart Escrow',
      location: 'KisanNexus Trading Engine',
      date: 'Aug 23, 2026 • 09:00 AM',
      actor: 'Direct Procurement: PureBite Foods Ltd.',
      status: 'completed',
      detail: 'Institutional purchase order #PO-8834 locked. Escrow funds secured at ₹2,780/quintal.',
    },
    {
      id: '06',
      title: 'Reefer Cold Chain Transit',
      location: 'En-route: Nashik to Mumbai (GPS Tracking: Live)',
      date: 'Aug 23, 2026 • 02:00 PM',
      actor: 'KisanNexus Verified Logistics Partner',
      status: 'in-progress',
      detail: 'Refrigerated container temp maintained at 11.8°C. Real-time IoT temperature telemetry active.',
    }
  ]
};

export const TESTIMONIALS = [
  {
    quote: "KisanNexus gave us direct access to institutional buyers in Mumbai and Pune without relying on exploitative middlemen. We received ₹2,780/quintal instead of ₹2,200 at the local mandi.",
    author: "Rameshwar Patil",
    role: "Tomato Farmer, 14 Acres",
    location: "Nashik, Maharashtra",
    metrics: "+26% Realized Revenue",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80",
  },
  {
    quote: "We source over 40 tons of grade A vegetables weekly for our retail chain. KisanNexus provides transparent batch traceability, lab reports, and automated procurement with 99.4% on-time fulfillment.",
    author: "Sunita Iyer",
    role: "Head of Agri-Sourcing, FreshRoots Retail",
    location: "Pune & Bengaluru",
    metrics: "40+ Tons / Week Sourced",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80",
  },
  {
    quote: "Managing 1,200+ smallholder farmers across 8 villages was chaotic before. KisanNexus’s FPO dashboard aggregates our crop volume, predicts price peaks, and links us with bulk buyers in minutes.",
    author: "Anand Deshmukh",
    role: "Chairman, Sahyadri Agri FPO",
    location: "Satara, Maharashtra",
    metrics: "1,248 Farmers Aggregated",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80",
  },
];

export const GOV_RESOURCES = [
  {
    id: 'gov-1',
    title: 'PM-KISAN Scheme Integration',
    category: 'Direct Income Support',
    description: 'Verify your beneficiary eligibility, linkage with Aadhaar/eKYC, and track upcoming installment disbursements directly in KisanNexus.',
    actionLabel: 'Check Status',
    link: 'https://pmkisan.gov.in',
  },
  {
    id: 'gov-2',
    title: 'e-NAM Inter-Mandi Trading',
    category: 'National Market Access',
    description: 'Seamlessly cross-list your KisanNexus verified batches across 1,000+ regulated APMC mandis nationwide for wider price discovery.',
    actionLabel: 'Explore Integration',
    link: 'https://enam.gov.in',
  },
  {
    id: 'gov-3',
    title: 'Agri-Infrastructure Fund (AIF)',
    category: 'Cold Storage & Farm Gate Subsidies',
    description: 'Access medium to long-term debt financing with 3% interest subvention for post-harvest management infrastructure and FPO packhouses.',
    actionLabel: 'View Subsidy Guide',
    link: '#',
  },
  {
    id: 'gov-4',
    title: 'Pradhan Mantri Fasal Bima (PMFBY)',
    category: 'Crop Insurance & Climate Risk',
    description: 'Automated satellite weather index tracking and fast-track claim settlement support for drought, unseasonal hail, or excess rain.',
    actionLabel: 'Claim Assistance',
    link: '#',
  }
];
