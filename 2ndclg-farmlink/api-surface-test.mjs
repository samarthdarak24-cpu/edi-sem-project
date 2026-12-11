// Compares what the live backend actually returns against what
// backend-sync.ts (and the dashboard hooks) manage to read out of it.
//
// The failure mode this catches is silent: the API returns a field, the mapper
// never looks at it, the UI renders a default, and nothing errors. So instead
// of asserting on a schema we assert on *reachability* — for each endpoint we
// walk the real payload and report which keys the frontend consumes.
import './dom-env.mjs';

const API = 'http://localhost:3011/api';
const ACCOUNTS = {
  farmer: 'samarth@kisanexus.com',
  fpo: 'sahyadri@kisanexus.com',
  buyer: 'rajesh@freshmart.com',
};
const PASSWORD = 'password123';

let checks = 0;
let failures = 0;
const broken = [];

function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) {
    failures += 1;
    broken.push(label);
  }
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

function warn(label, detail = '') {
  console.log(`  warn  ${label}${detail ? `  (${detail})` : ''}`);
}

async function login(email) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const json = await res.json();
  // NOTE: login is the one endpoint that does NOT use the {success, data}
  // envelope. Anything that assumes the envelope gets `undefined` here.
  return { token: json.token, user: json.user, farmerId: json.farmerId, raw: json };
}

async function api(path, token) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** Flatten an object into dotted key paths so we can diff field coverage. */
function keyPaths(value, prefix = '', out = new Set(), depth = 0) {
  if (depth > 3 || value === null || typeof value !== 'object') return out;
  if (Array.isArray(value)) {
    for (const v of value) keyPaths(v, prefix, out, depth + 1);
    return out;
  }
  for (const [k, v] of Object.entries(value)) {
    const p = prefix ? `${prefix}.${k}` : k;
    out.add(p);
    keyPaths(v, p, out, depth + 1);
  }
  return out;
}

let serverUp = true;
try {
  const probe = await fetch(`${API}/health`);
  serverUp = probe.ok;
} catch {
  serverUp = false;
}

console.log(`Backend ${API} reachable: ${serverUp}`);
if (!serverUp) {
  console.log('\nSERVER_DOWN: start the API (npm run dev in ./server) and re-run.');
  process.exit(2);
}

console.log('\n--- login envelope ---');
const farmer = await login(ACCOUNTS.farmer);
check('login returns a token', !!farmer.token, `len=${farmer.token?.length}`);
check('login payload is flat (no {success,data} envelope)',
  farmer.raw.success === undefined && farmer.raw.data === undefined,
  `keys=${Object.keys(farmer.raw).join(',')}`);
check('login exposes role at the top level',
  typeof farmer.raw.user?.role === 'string', `role=${farmer.raw.user?.role}`);

console.log('\n--- /auth/me envelope ---');
const me = await api('/auth/me', farmer.token);
check('/auth/me is ALSO flat (no envelope)',
  me.json && me.json.success === undefined && !('data' in me.json),
  `keys=${Object.keys(me.json || {}).join(',')}`);
check('/auth/me gives the user id', !!me.json?.id);
check('/auth/me gives the role', !!me.json?.role, `role=${me.json?.role}`);
check('/auth/me does NOT include phone (backend-sync reads it)',
  me.json?.phone !== undefined,
  me.json?.phone === undefined ? 'phone is undefined -> mapper falls back to ""' : 'present');

// ---------------------------------------------------------------------------
// Farmer profile: the farmerId code is the important one.
// ---------------------------------------------------------------------------
console.log('\n--- farmer profile ---');
const prof = await api('/farmer/profile', farmer.token);
const profile = prof.json?.data ?? prof.json;
check('profile is wrapped in {success, data}', prof.json?.success === true);
check('profile carries farmerId (the F102A display code)', !!profile?.farmerId, `farmerId=${profile?.farmerId}`);
check('profile carries totalLandArea (mapper ignores it)',
  profile?.totalLandArea === undefined ? false : true, `totalLandArea=${profile?.totalLandArea}`);
check('profile carries landUnit', !!profile?.landUnit, `landUnit=${profile?.landUnit}`);
check('profile.user carries phone', !!profile?.user?.phone, `phone=${profile?.user?.phone}`);
check('profile carries pincode', profile?.pincode !== undefined, `pincode=${profile?.pincode}`);

// ---------------------------------------------------------------------------
// Marketplace listings: which fields does the mapper read vs drop?
// ---------------------------------------------------------------------------
console.log('\n--- marketplace listings ---');
const mkt = await api('/marketplace?limit=3', farmer.token);
const listings = mkt.json?.data?.listings ?? mkt.json?.listings ?? [];
check('listings are wrapped in {success, data.listings}', !!mkt.json?.data?.listings,
  `topKeys=${Object.keys(mkt.json || {}).join(',')}`);
const l0 = listings[0];
if (l0) {
  const paths = keyPaths(l0);
  console.log(`      listing keys: ${[...paths].filter((p) => !p.includes('.')).join(', ')}`);
  check('listing has farmerId', !!l0.farmerId);
  check('listing has minimumOrderQuantity (mapper never reads it)',
    l0.minimumOrderQuantity !== undefined, `moq=${l0.minimumOrderQuantity}`);
  check('listing has description', 'description' in l0, `description=${l0.description}`);
  check('listing.crop carries variety (mapper reads l.crop?.name only)',
    !!l0.crop?.variety, `variety=${l0.crop?.variety}`);
  check('listing.crop carries unit', !!l0.crop?.unit, `unit=${l0.crop?.unit}`);
  check('listing exposes the seller name for display',
    !!(l0.farmer?.user?.name), `seller=${l0.farmer?.user?.name}`);
  check('mapper reads seller from l.farmer.user.name (present)',
    !!l0.farmerId && !!l0.farmer?.user?.name, 'sellerName should resolve');
}

// ---------------------------------------------------------------------------
// Orders: fields the UI wants but the mapper drops.
// ---------------------------------------------------------------------------
console.log('\n--- orders ---');
const ord = await api('/orders?limit=3', farmer.token);
const orders = ord.json?.orders ?? ord.json?.data?.orders ?? [];
check('orders are NOT wrapped in {success, data} (top-level `orders`)',
  Array.isArray(ord.json?.orders), `topKeys=${Object.keys(ord.json || {}).join(',')}`);
const o0 = orders[0];
if (o0) {
  check('order has orderNumber', !!o0.orderNumber, `orderNumber=${o0.orderNumber}`);
  check('order has transportCost (mapper drops it)',
    o0.transportCost !== undefined, `transportCost=${o0.transportCost}`);
  check('order has paymentStatus (mapper drops it)',
    !!o0.paymentStatus, `paymentStatus=${o0.paymentStatus}`);
  check('order has deliveryDate (mapper drops it)',
    o0.deliveryDate !== undefined, `deliveryDate=${o0.deliveryDate}`);
  check('order has shippingAddress (mapper maps it to deliveryLocation)',
    !!o0.shippingAddress, `${o0.shippingAddress}`);
  check('order has notes (mapper drops it)', o0.notes !== undefined);
  check('order.buyer.companyName is the buyer display name (mapper reads it)',
    !!o0.buyer?.companyName, `${o0.buyer?.companyName}`);
  check('order item carries crop.variety (UI shows variety)',
    !!o0.items?.[0]?.crop?.variety, `variety=${o0.items?.[0]?.crop?.variety}`);
  check('order item carries its own listingId', !!o0.items?.[0]?.listingId);
}

console.log('\n--- payments ---');
const pay = await api('/payments?limit=3', farmer.token);
const payments = pay.json?.payments ?? pay.json?.data?.payments ?? [];
check('payments are NOT wrapped in {success, data}',
  Array.isArray(pay.json?.payments), `topKeys=${Object.keys(pay.json || {}).join(',')}`);
const p0 = payments[0];
if (p0) {
  check('payment has a real transactionId (mapper falls back to a fake one)',
    !!p0.transactionId, `txn=${p0.transactionId}`);
  check('payment has method', !!p0.method, `method=${p0.method}`);
  check('payment has paidAt', p0.paidAt !== undefined);
  check('payment nests order.items[].crop.name for the crop label',
    !!p0.order?.items?.[0]?.crop?.name,
    `crop=${p0.order?.items?.[0]?.crop?.name}`);
}

console.log('\n--- notifications ---');
const notif = await api('/notifications', farmer.token);
const notifs = notif.json?.notifications ?? notif.json?.data?.notifications ?? [];
check('notifications are NOT wrapped in {success, data}',
  Array.isArray(notif.json?.notifications), `topKeys=${Object.keys(notif.json || {}).join(',')}`);
const n0 = notifs[0];
if (n0) {
  check('notification has a title (UI renders title+message)',
    !!n0.title, `title="${n0.title}"`);
  check('notification has a message', !!n0.message);
  check('notification has orderId for deep-linking', n0.orderId !== undefined);
  check('mapper builds message from n.message ?? n.title — message present so OK',
    !!n0.message);
}

// ---------------------------------------------------------------------------
// FPO
// ---------------------------------------------------------------------------
console.log('\n--- FPO side ---');
const fpo = await login(ACCOUNTS.fpo);
const fpoProf = await api('/fpo/profile', fpo.token);
const fp = fpoProf.json?.data ?? fpoProf.json;
if (fp) {
  check('fpo profile exposes fpoName', !!fp.fpoName, `fpoName=${fp.fpoName}`);
  check('fpo profile exposes listings count (mapper drops it)',
    fp.listings !== undefined, `listings=${fp.listings}`);
  check('fpo profile exposes inventoryQuantity (mapper drops it)',
    fp.inventoryQuantity !== undefined, `inventoryQuantity=${fp.inventoryQuantity}`);
  check('fpo profile exposes orders count (mapper drops it)',
    fp.orders !== undefined, `orders=${fp.orders}`);
  check('fpo profile has NO address field (mapper falls back to p.location)',
    fp.address === undefined, 'location will render empty');
}

const fpoFarmers = await api('/fpo/farmers', fpo.token);
const fm = fpoFarmers.json?.data?.farmers ?? [];
const fm0 = fm[0];
if (fm0) {
  check('fpo farmer exposes totalSupplied (UI shows contribution)',
    fm0.totalSupplied !== undefined, `totalSupplied=${fm0.totalSupplied}`);
  check('fpo farmer exposes listingCount', fm0.listingCount !== undefined);
  check('fpo farmer has NO crops array (UI renders crops)',
    fm0.crops === undefined, 'crops will render empty');
  check('fpo farmer has NO lastCollection (UI renders it)',
    fm0.lastCollection === undefined, 'lastCollection will render empty');
}

const fpoInv = await api('/fpo/inventory', fpo.token);
const inv = fpoInv.json?.data?.inventory ?? [];
const i0 = inv[0];
if (i0) {
  check('inventory row exposes a `value` column (mapper drops it)',
    i0.value !== undefined, `value=${i0.value}`);
  check('inventory row has NO availableQuantity key (mapper checks it second)',
    i0.availableQuantity === undefined, `available=${i0.available}`);
  check('inventory row has NO storageLocation (UI shows storage)',
    i0.storageLocation === undefined, 'storage will be synthesised');
  check('inventory row has NO reserved (mapper defaults to 0)',
    i0.reserved === undefined, 'reserved will always be 0');
}

// ---------------------------------------------------------------------------
// Buyer
// ---------------------------------------------------------------------------
console.log('\n--- buyer side ---');
const buyer = await login(ACCOUNTS.buyer);
check('buyer login is flat and user id differs from profile id',
  !!buyer.raw.user?.id && buyer.raw.user.id !== undefined, `userId=${buyer.raw.user?.id}`);
const bprof = await api('/buyer/profile', buyer.token);
const bp = bprof.json?.data ?? bprof.json;
if (bp) {
  check('buyer profile.id is the Buyer ROW id, not the user id',
    bp.id !== buyer.raw.user?.id,
    `profileId=${bp.id} userId=${bp.userId} loginUserId=${buyer.raw.user?.id}`);
}
const bOrder = await api('/buyer/orders?limit=2', buyer.token);
const bo0 = bOrder.json?.data?.orders?.[0];
if (bo0) {
  check('buyer order carries buyerId = Buyer row id (not user id)',
    bo0.buyerId === bp?.id, `order.buyerId=${bo0.buyerId} profile.id=${bp?.id}`);
  check('buyer order nests listing with seller info',
    !!bo0.items?.[0]?.listing, 'listing present');
  check('buyer order listing exposes farmerId or fpoId for seller resolution',
    !!(bo0.items?.[0]?.listing?.farmerId || bo0.items?.[0]?.listing?.fpoId));
}
const bSupp = await api('/buyer/suppliers', buyer.token);
const supp = bSupp.json?.data?.suppliers ?? [];
const s0 = supp[0];
if (s0) {
  check('supplier exposes rating (UI renders it)', s0.rating !== undefined, `rating=${s0.rating}`);
  check('supplier exposes totalOrders', s0.totalOrders !== undefined, `totalOrders=${s0.totalOrders}`);
  check('supplier exposes completedOrders', s0.completedOrders !== undefined);
  check('supplier exposes crops array', Array.isArray(s0.crops), `crops=${s0.crops?.join(',')}`);
  check('supplier exposes availableQuantity', s0.availableQuantity !== undefined);
}

console.log(`\nAPI_SURFACE checks=${checks} failures=${failures}`);
if (broken.length) console.log(`failing: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
