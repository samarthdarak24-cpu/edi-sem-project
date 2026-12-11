// Government scheme catalogue.
//
// There is no GovernmentScheme model in the Prisma schema — schemes are
// reference data that ships with the app rather than user-generated rows, so
// they live here and are served by both /api/schemes and /api/admin/schemes.
// Kept in sync with the frontend store (src/system/store.ts).

export interface SchemeRules {
  /** Hard gates. When profile data is present and fails, status is not_eligible. */
  maxLandHa?: number;
  requireVerified?: boolean;
  minFpoMembers?: number;
  requireTradeLicence?: boolean;
  requireWarehouse?: boolean;
  /** Positive relevance signal, not a gate. */
  boostIfIrrigation?: boolean;
}

export interface GovernmentScheme {
  id: string;
  name: string;
  description: string;
  eligibility: string;
  benefits: string;
  deadline: string;
  state: string;
  crop: string;
  targetRole: 'FARMER' | 'FPO' | 'BUYER' | 'ALL';
  requiredDocuments: string;
  officialSource: string;
  isActive: boolean;
  category?: string;
  applyUrl?: string;
  /** Scheme's official website (may differ from the apply deep-link). */
  officialUrl?: string;
  /** Guideline/notification PDF, when the source only publishes documents. */
  guidelinesUrl?: string;
  effort?: 'LOW' | 'MEDIUM' | 'HIGH';
  rules?: SchemeRules;
}

const BASE_SCHEMES: GovernmentScheme[] = [
  {
    id: 'S1',
    name: 'PM-KISAN (Pradhan Mantri Kisan Samman Nidhi)',
    description:
      'Direct income support of ₹6,000/year to all landholding farmer families across the country in three equal installments.',
    eligibility: 'All landholding farmer families. Tenant or landless farmers are not eligible.',
    benefits: '₹6,000/year',
    deadline: 'Rolling application',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments: 'Aadhaar, Land record (7/12 extract), Bank Account details',
    officialSource: 'pmkisan.gov.in',
    isActive: true,
  },
  {
    id: 'S2',
    name: 'PMFBY (Pradhan Mantri Fasal Bima Yojana)',
    description:
      'Premium crop insurance coverage against non-preventable natural risks, drought, floods, pests & diseases from sowing to post-harvest.',
    eligibility:
      'All farmers growing notified crops in notified areas including sharecroppers.',
    benefits:
      'Yield protection & financial support for crop loss, premium capped at 2% for Kharif, 1.5% for Rabi.',
    deadline: 'Decided per crop season',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments: 'Sowing certificate, Land holding papers, Aadhaar, Bank Details',
    officialSource: 'pmfby.gov.in',
    isActive: true,
  },
  {
    id: 'S3',
    name: 'PMKSY (Per Drop More Crop - Drip)',
    description:
      'Financial assistance for installing micro-irrigation systems (drip/sprinkler) to improve farm-level water use efficiency.',
    eligibility:
      'All farmers possessing cultivation land. Cooperative societies, FPOs, and NGOs are eligible.',
    benefits:
      'Up to 55% subsidy for small and marginal farmers, 45% for other farmers.',
    deadline: 'Apply before sowing',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments:
      'Water connection proof, 7/12 land extract, soil test report, electricity bill',
    officialSource: 'pmksy.gov.in',
    isActive: true,
  },
  {
    id: 'S4',
    name: 'Sub-Mission on Agricultural Mechanization (SMAM)',
    description:
      'Subsidy support for purchasing agricultural machinery and implements like tractors, power tillers, seeders, and rotavators.',
    eligibility:
      'Individual farmers, women farmers, SC/ST, and small/marginal farmers.',
    benefits:
      '40% to 50% subsidy on purchase price of approved agricultural implements.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments:
      'Land registration record, Aadhaar card, quotation of machine, bank account copy',
    officialSource: 'agrimachinery.nic.in',
    isActive: true,
  },
  {
    id: 'S5',
    name: 'National Horticulture Mission (NHM)',
    description:
      'Financial support for establishing new orchards, nursery development, cold storage, and rejuvenation of senile plantations.',
    eligibility:
      'Individual farmers or groups who possess land suitable for horticulture.',
    benefits:
      '35% to 50% subsidy on establishment and maintenance cost of horticultural crops.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments:
      'Land possession certificate, water test report, project proposal details',
    officialSource: 'midh.gov.in',
    isActive: true,
  },
  {
    id: 'S6',
    name: 'Formation and Promotion of FPOs (10,000 FPO Scheme)',
    description:
      'Central sector scheme to form and promote 10,000 new Farmer Producer Organisations with equity grant and credit guarantee support.',
    eligibility:
      'Registered FPOs with a minimum of 300 member farmers, or 100 in hilly and tribal districts.',
    benefits:
      'Equity grant up to ₹18.75 lakh per FPO plus a credit guarantee facility of up to ₹2 crore.',
    deadline: 'Rolling application via implementing agencies',
    state: 'All',
    crop: 'All',
    targetRole: 'FPO',
    requiredDocuments:
      'FPO registration certificate, member farmer register, audited accounts, business plan',
    officialSource: 'sfacindia.com',
    isActive: true,
  },
  {
    id: 'S7',
    name: 'Agriculture Infrastructure Fund (AIF)',
    description:
      'Medium-term debt financing for post-harvest infrastructure such as warehouses, cold storage, sorting and grading units.',
    eligibility:
      'FPOs, farmers, agri-entrepreneurs, cooperatives and private companies.',
    benefits:
      '3% interest subvention plus credit guarantee cover on loans up to ₹2 crore.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FPO',
    requiredDocuments:
      'Project report, land documents, FPO incorporation certificate, bank sanction letter',
    officialSource: 'agriinfra.dac.gov.in',
    isActive: true,
  },
  {
    id: 'S8',
    name: 'Credit Guarantee Fund for FPOs',
    description:
      'Collateral-free credit guarantee cover on loans extended to Farmer Producer Organisations by eligible lending institutions.',
    eligibility:
      'FPOs registered under any state or central statute with a satisfactory track record.',
    benefits:
      'Guarantee cover up to 85% of the loan amount, subject to a ceiling of ₹2 crore per FPO.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FPO',
    requiredDocuments:
      'FPO registration, audited financials, loan application, promoter contribution proof',
    officialSource: 'sfacindia.com',
    isActive: true,
  },
];

// Metadata kept separate so the original catalogue entries stay readable.
// Every rule number is traceable to the scheme's official source above.
const SCHEME_META: Record<string, Pick<GovernmentScheme, 'category' | 'applyUrl' | 'officialUrl' | 'effort' | 'rules'>> = {
  S1: { category: 'Income Support', applyUrl: 'https://pmkisan.gov.in/', effort: 'LOW', rules: { maxLandHa: 2 } },
  S2: { category: 'Insurance', applyUrl: 'https://pmfby.gov.in/', effort: 'MEDIUM', rules: { requireVerified: true } },
  S3: { category: 'Irrigation', applyUrl: 'https://pmksy.gov.in/', effort: 'MEDIUM', rules: { boostIfIrrigation: true } },
  S4: { category: 'Mechanization', applyUrl: 'https://agrimachinery.nic.in/', effort: 'MEDIUM' },
  S5: { category: 'Horticulture', applyUrl: 'https://midh.gov.in/', effort: 'MEDIUM' },
  S6: { category: 'FPO Development', applyUrl: 'https://enam.gov.in/web/fpo', effort: 'HIGH', rules: { minFpoMembers: 300 } },
  S7: { category: 'Infrastructure', applyUrl: 'https://agriinfra.dac.gov.in/', effort: 'HIGH' },
  S8: { category: 'Credit', applyUrl: 'https://sfacindia.com/', effort: 'HIGH' },
  S9: { category: 'Credit', applyUrl: 'https://www.nabard.org/', effort: 'MEDIUM', rules: { requireVerified: true } },
  // Verified 2026-12-11 (HTTP 200): soilhealthcard.gov.in is dead; the DAC
  // soil-health portal is the live official home. The old MoFPI deep path
  // 404s; the verified ministry portal (200) is the apply entry point.
  S10: { category: 'Input Support', applyUrl: 'https://soilhealth.dac.gov.in/', effort: 'LOW' },
  S11: { category: 'Food Processing', applyUrl: 'https://www.mofpi.gov.in/', effort: 'HIGH' },
  S12: { category: 'Market Access', applyUrl: 'https://enam.gov.in/', effort: 'MEDIUM', rules: { requireTradeLicence: true } },
  S13: { category: 'Credit', applyUrl: 'https://www.mudra.org.in/', effort: 'MEDIUM' },
  S14: { category: 'Food Processing', applyUrl: 'https://pmfme.mofpi.gov.in/', effort: 'MEDIUM' },
  // pkvy.dac.gov.in no longer resolves; the national myScheme PKVY page
  // (verified 200) is the live official entry.
  S15: { category: 'Sustainable Farming', applyUrl: 'https://www.myscheme.gov.in/schemes/pkvy', effort: 'MEDIUM' },
  S16: { category: 'Infrastructure', applyUrl: 'https://wdra.gov.in/', effort: 'HIGH', rules: { requireWarehouse: true } },
  S17: { category: 'Livelihood', applyUrl: 'https://madhukranti.org/', effort: 'MEDIUM' },
};

const NEW_SCHEMES: GovernmentScheme[] = [
  {
    id: 'S9',
    name: 'Kisan Credit Card (KCC)',
    description: 'Short-term crop production credit, post-harvest expenses and farm asset loans through banks at concessional interest with subvention for timely repayment.',
    eligibility: 'Landholding farmers, tenants and sharecroppers in participating states with Aadhaar and a bank account.',
    benefits: 'Crop loan up to ₹3 lakh at about 7% effective interest after subvention and prompt-repayment incentive.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments: 'Land papers, Aadhaar, bank passbook, crop pattern',
    officialSource: 'nabard.org.in',
    isActive: true,
  },
  {
    id: 'S10',
    name: 'Soil Health Card Scheme',
    description: 'Free soil testing and a soil health card issued every three years with nutrient status and crop-specific fertiliser recommendations.',
    eligibility: 'All farmers with a land holding and a valid land record.',
    benefits: 'Free soil test for 14 parameters including NPK and micronutrients, with fertiliser advisories.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments: 'Land record, farmer ID or Aadhaar',
    officialSource: 'soilhealth.dac.gov.in',
    isActive: true,
  },
  {
    id: 'S11',
    name: 'PM Kisan SAMPADA Yojana',
    description: 'Capital subsidy for food processing units, cold chains, integrated packing centres and agro-processing clusters.',
    eligibility: 'Food processing units, FPOs, SHGs, cooperatives and agri-entrepreneurs with a viable project and bank loan.',
    benefits: 'Capital subsidy typically 35% to 50% of project cost; higher support for infrastructure in hilly and north-eastern states.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'BUYER',
    requiredDocuments: 'Project report, Udyam registration, bank loan sanction, land documents',
    officialSource: 'mofpi.gov.in',
    isActive: true,
  },
  {
    id: 'S12',
    name: 'e-NAM (National Agriculture Market)',
    description: 'Online trading platform connecting registered APMC mandis for transparent bidding, assaying and electronic settlement.',
    eligibility: 'Traders and commission agents with a valid APMC licence, plus registered FPOs and farmers on participating mandis.',
    benefits: 'Access to more than 1,000 integrated APMC mandis, online bids, quality assay certificates and digital payments.',
    deadline: 'Open',
    state: 'All',
    crop: 'All',
    targetRole: 'BUYER',
    requiredDocuments: 'APMC trade licence, Aadhaar, bank account, GST details where applicable',
    officialSource: 'enam.gov.in',
    isActive: true,
  },
  {
    id: 'S13',
    name: 'PM MUDRA Yojana',
    description: 'Collateral-free loans for non-corporate small enterprises including agri traders, processors, input dealers and service providers.',
    eligibility: 'Non-corporate small business enterprises with a viable business plan and no bank default history.',
    benefits: 'Loans up to ₹50,000 (Shishu), ₹5 lakh (Kishore) and ₹20 lakh (Tarun) without collateral.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'BUYER',
    requiredDocuments: 'Business plan, Aadhaar, bank statement, Udyam registration where applicable',
    officialSource: 'mudra.org.in',
    isActive: true,
  },
  {
    id: 'S14',
    name: 'PM Formalisation of Micro Food Processing Enterprises (PMFME)',
    description: 'Credit-linked capital subsidy and handholding for micro food processing units, FPOs and self-help groups.',
    eligibility: 'Micro food processing enterprises, FPOs, SHGs and cooperatives with Udyam registration and a bank loan.',
    benefits: '35% capital subsidy up to ₹10 lakh; 40% for SC/ST, women-led and Himalayan or north-eastern units.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'BUYER',
    requiredDocuments: 'Udyam registration, project cost estimate, bank loan proposal, food safety licence',
    officialSource: 'pmfme.mofpi.gov.in',
    isActive: true,
  },
  {
    id: 'S15',
    name: 'Paramparagat Krishi Vikas Yojana (PKVY)',
    description: 'Support for organic farming clusters, participatory guarantee systems and organic certification of farm produce.',
    eligibility: 'Individual farmers and farmer groups or FPOs transitioning to or practising organic farming.',
    benefits: 'About ₹15,000 per hectare over three years, including support for PGS certification and organic inputs.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FARMER',
    requiredDocuments: 'Land record, cluster or group registration, organic farming plan',
    officialSource: 'myscheme.gov.in',
    isActive: true,
  },
  {
    id: 'S16',
    name: 'WDRA Warehouse Registration',
    description: 'Registration of storage facilities under the Warehousing Development and Regulatory Authority to issue negotiable warehouse receipts.',
    eligibility: 'Warehouse owners, FPOs, cooperatives and agri-businesses with storage infrastructure and quality assay facilities.',
    benefits: 'Negotiable warehouse receipts, assured storage standards and access to pledge financing from banks.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FPO',
    requiredDocuments: 'Warehouse ownership or lease proof, layout plan, assaying arrangement, registration details',
    officialSource: 'wdra.gov.in',
    isActive: true,
  },
  {
    id: 'S17',
    name: 'National Beekeeping and Honey Mission (NBHM)',
    description: 'Support for beekeeping, honey processing units and FPOs across the honey value chain through the Madhukranti portal.',
    eligibility: 'Beekeepers, FPOs, SHGs and agri-entrepreneurs with apiary or honey processing activity.',
    benefits: 'Subsidy for bee boxes, honey extractors, processing units, testing labs and marketing support.',
    deadline: 'Rolling',
    state: 'All',
    crop: 'All',
    targetRole: 'FPO',
    requiredDocuments: 'FPO registration or beekeeper ID, apiary details, project proposal',
    officialSource: 'madhukranti.org',
    isActive: true,
  },
];

export const GOVERNMENT_SCHEMES: GovernmentScheme[] = [...BASE_SCHEMES, ...NEW_SCHEMES].map((s) => {
  const meta = SCHEME_META[s.id];
  return {
    ...s,
    ...meta,
    // Official website defaults to the apply portal root for curated rows.
    officialUrl: meta?.officialUrl ?? meta?.applyUrl ?? s.officialSource,
  };
});

export function findSchemes(opts: { state?: string; crop?: string } = {}) {
  return GOVERNMENT_SCHEMES.filter((s) => {
    if (!s.isActive) return false;
    if (opts.state && opts.state !== 'All' && s.state !== opts.state && s.state !== 'All') {
      return false;
    }
    if (opts.crop && opts.crop !== 'All' && s.crop !== opts.crop && s.crop !== 'All') {
      return false;
    }
    return true;
  });
}
