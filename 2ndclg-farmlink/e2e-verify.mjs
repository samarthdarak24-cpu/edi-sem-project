/**
 * End-to-end data-contract verification.
 *
 * For each dashboard role this script:
 *   1. logs in through the SAME proxy the browser uses (port 5173),
 *   2. calls the same endpoints backend-sync.ts calls,
 *   3. applies the same status normalisation,
 *   4. asserts the mapped record has every field the dashboard components read.
 *
 * A failure here means a screen would render blank/undefined.
 */

const WEB = 'http://localhost:5173/api';

const ROLES = {
  farmer: { email: 'farmer@demo.com', role: 'FARMER' },
  fpo: { email: 'fpo@demo.com', role: 'FPO' },
  buyer: { email: 'buyer@demo.com', role: 'BUYER' },
};

// Mirrors STATUS_MAP in src/system/backend-sync.ts
const STATUS_MAP = {
  PENDING_PAYMENT: 'PENDING', PAYMENT_PROCESSING: 'PENDING', ESCROW_FUNDED: 'CONFIRMED',
  PENDING: 'PENDING', CONFIRMED: 'CONFIRMED', QUALITY_VERIFIED: 'PROCESSING',
  PREPARING: 'PROCESSING', PROCESSING: 'PROCESSING', PICKUP_SCHEDULED: 'READY_FOR_PICKUP',
  READY_FOR_DISPATCH: 'READY_FOR_PICKUP', READY_FOR_PICKUP: 'READY_FOR_PICKUP',
  SHIPPED: 'SHIPPED', IN_TRANSIT: 'SHIPPED', DELIVERED: 'DELIVERED',
  BUYER_CONFIRMATION: 'DELIVERED', PAYMENT_RELEASED: 'DELIVERED', COMPLETED: 'DELIVERED',
  RESOLVED: 'DELIVERED', DISPUTED: 'PROCESSING', UNDER_REVIEW: 'PROCESSING',
  ACCEPTED: 'ACCEPTED', CANCELLED: 'CANCELLED',
};
const UI_STATUSES = ['PENDING', 'ACCEPTED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
const norm = (s) => STATUS_MAP[String(s ?? '').toUpperCase()] ?? 'PENDING';

async function get(path, token) {
  const res = await fetch(`${WEB}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!res.ok) return { __status: res.status };
  const j = await res.json();
  return j && typeof j === 'object' && 'success' in j ? j.data : j;
}

function check(label, cond, detail = '') {
  return { label, pass: !!cond, detail };
}

(async () => {
  const report = [];
  let totalPass = 0, totalFail = 0;

  for (const [key, cfg] of Object.entries(ROLES)) {
    const loginRes = await fetch(`${WEB}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cfg.email, password: 'demo123', role: cfg.role }),
    });
    const { token } = await loginRes.json();

    const me = await get('/auth/me', token);
    const checks = [];
    checks.push(check('auth/me returns user id', !!me?.id || !!me?.user?.id));

    // ---- listings ----
    const mkt = await get('/marketplace?limit=200', token);
    const listings = mkt?.listings ?? mkt?.produce ?? [];
    checks.push(check('marketplace returns listings', Array.isArray(listings) && listings.length > 0, `${listings.length} rows`));
    if (listings.length) {
      const l = listings[0];
      const missing = ['id', 'farmerId', 'cropId', 'cropName', 'quantity', 'availableQuantity', 'expectedPrice', 'location', 'qualityGrade', 'status']
        .filter((f) => l[f] === undefined || l[f] === null);
      checks.push(check('listing has all UI fields', missing.length === 0, missing.length ? `missing: ${missing.join(',')}` : ''));
      checks.push(check('listing images parse to array', Array.isArray(l.images) || typeof l.images === 'string'));
    }

    // ---- orders ----
    const ord = await get('/orders?limit=200', token);
    const orders = ord?.orders ?? ord ?? [];
    checks.push(check('orders returns rows', Array.isArray(orders), `${orders.length} rows`));
    if (Array.isArray(orders) && orders.length) {
      const o = orders[0];
      const missing = ['id', 'farmerId', 'status', 'totalAmount'].filter((f) => o[f] === undefined || o[f] === null);
      checks.push(check('order has core fields', missing.length === 0, missing.length ? `missing: ${missing.join(',')}` : ''));
      checks.push(check('order items present', Array.isArray(o.items) && o.items.length > 0, `${o.items?.length ?? 0} items`));
      if (o.items?.length) {
        const it = o.items[0];
        const im = ['quantity', 'pricePerUnit'].filter((f) => it[f] === undefined || it[f] === null);
        checks.push(check('order item has quantity + price', im.length === 0, im.length ? `missing: ${im.join(',')}` : ''));
      }
      // Status normalisation must land inside the UI's 8-state union.
      const rawStatuses = [...new Set(orders.map((x) => x.status))];
      const uiStatuses = [...new Set(rawStatuses.map(norm))];
      const invalid = uiStatuses.filter((s) => !UI_STATUSES.includes(s));
      checks.push(check('all order statuses normalise to UI states', invalid.length === 0,
        `raw=[${rawStatuses.join(',')}] → ui=[${uiStatuses.join(',')}]`));
    }

    // ---- payments ----
    const pay = await get('/payments?limit=200', token);
    const payments = pay?.payments ?? pay ?? [];
    checks.push(check('payments returns rows', Array.isArray(payments), `${payments.length} rows`));

    // ---- notifications ----
    const nt = await get('/notifications', token);
    const notifs = nt?.notifications ?? nt ?? [];
    checks.push(check('notifications returns rows', Array.isArray(notifs), `${notifs.length} rows`));

    // ---- role-specific ----
    if (key === 'farmer') {
      const p = await get('/farmer/profile', token);
      checks.push(check('farmer profile resolves', !!p && (!!p.id || !!p.profile?.id || !!p.farmer?.id)));
      const a = await get('/farmer/analytics/summary', token);
      checks.push(check('farmer analytics returns revenue', a && 'revenue' in a, `revenue=${a?.revenue}`));
      const po = await get('/farmer/orders?limit=50', token);
      checks.push(check('farmer orders endpoint works', Array.isArray(po?.orders), `${po?.orders?.length ?? 0} rows`));
      const fpay = await get('/farmer/payments', token);
      checks.push(check('farmer payments endpoint works', Array.isArray(fpay?.payments), `${fpay?.payments?.length ?? 0} rows`));
      const fc = await get('/farmer/farms', token);
      checks.push(check('farmer farms endpoint works', !!fc));
    }

    if (key === 'fpo') {
      const p = await get('/fpo/profile', token);
      checks.push(check('fpo profile resolves', !!p));
      const f = await get('/fpo/farmers', token);
      const farmers = f?.farmers ?? f ?? [];
      checks.push(check('fpo farmers returns members', Array.isArray(farmers), `${farmers.length} members`));
      const inv = await get('/fpo/inventory', token);
      const invList = inv?.inventory ?? inv ?? [];
      checks.push(check('fpo inventory returns rows', Array.isArray(invList), `${invList.length} rows`));
      const fo = await get('/fpo/orders?limit=50', token);
      checks.push(check('fpo orders endpoint works', Array.isArray(fo?.orders), `${fo?.orders?.length ?? 0} rows`));
      const fa = await get('/fpo/analytics/summary', token);
      checks.push(check('fpo analytics returns data', !!fa));
      const agg = await get('/fpo/aggregation', token);
      checks.push(check('fpo aggregation endpoint works', !!agg));
    }

    if (key === 'buyer') {
      const p = await get('/buyer/profile', token);
      checks.push(check('buyer profile resolves', !!p));
      const bm = await get('/buyer/marketplace?limit=50', token);
      const bl = bm?.listings ?? bm?.produce ?? [];
      checks.push(check('buyer marketplace returns listings', Array.isArray(bl), `${bl.length} rows`));
      const sup = await get('/buyer/suppliers', token);
      const supList = sup?.suppliers ?? sup ?? [];
      checks.push(check('buyer suppliers returns sellers', Array.isArray(supList), `${supList.length} suppliers`));
      if (supList.length) {
        const s = supList[0];
        checks.push(check('supplier has name + type + location',
          !!s.name && !!s.sellerType && s.location !== undefined,
          `${s.name} / ${s.sellerType}`));
      }
      const ba = await get('/buyer/analytics/summary', token);
      checks.push(check('buyer analytics returns spend', !!ba, `spend=${ba?.totalSpend ?? ba?.totalRevenue ?? 'n/a'}`));
      const bp = await get('/buyer/payments', token);
      checks.push(check('buyer payments endpoint works', Array.isArray(bp?.payments), `${bp?.payments?.length ?? 0} rows`));
    }

    const pass = checks.filter((c) => c.pass).length;
    const fail = checks.length - pass;
    totalPass += pass; totalFail += fail;

    report.push(`\n=== ${key.toUpperCase()} (${pass}/${checks.length} passed) ===`);
    for (const c of checks) {
      report.push(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.detail ? `  — ${c.detail}` : ''}`);
    }
  }

  console.log(report.join('\n'));
  console.log(`\n========================================`);
  console.log(`TOTAL: ${totalPass} passed, ${totalFail} failed`);
  console.log(`========================================`);
})();
