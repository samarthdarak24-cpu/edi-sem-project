// Reproduce the reported 401 storm, then prove it now self-heals.
//
// The user's console showed /api/auth/me, /api/farmer/produce and
// /api/logistics/{dashboard,shipments} all 401ing repeatedly on :5173.
// That is the signature of a STALE token: the guard lets you in (a user blob is
// stored) but the server rejects the token, and nothing ever clears it.
import { launch, goto, close, BASE as DEV_BASE } from './_harness.mjs';

// Point at the production build on :3011 with TEST_BASE=http://localhost:3011
const BASE = process.env.TEST_BASE || DEV_BASE;

const STALE = 'cmuicg1gv0003yi205asq44m6'; // not a current User.id

const page = await launch({ viewport: { width: 1440, height: 900 } });
const hits = [];
page.on('response', (r) => {
  const u = r.url();
  if (u.includes('/api/')) hits.push({ status: r.status(), path: u.replace(BASE, '') });
});

const results = [];
const check = (l, ok, d = '') => { results.push({ l, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${d ? ' — ' + d : ''}`); };

// Seed a stale session exactly like an expired one.
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.evaluate((t) => {
  localStorage.setItem('kisanexus_token', t);
  localStorage.setItem('kn_token', t);
  localStorage.setItem('kisanexus_user', JSON.stringify({ id: t, name: 'Stale', email: 's@x.com', role: 'FARMER' }));
  localStorage.setItem('kn_user', JSON.stringify({ id: t, name: 'Stale', email: 's@x.com', role: 'FARMER' }));
}, STALE);
console.log('seeded stale token\n');

// ---- visit the page from the user's log ----
hits.length = 0;
await page.goto(`${BASE}/farmer/logistics`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(12000);

const n401 = hits.filter((h) => h.status === 401);
const uniq = [...new Set(hits.map((h) => `${h.status} ${h.path}`))];
console.log('401 count:', n401.length);
console.log('distinct:', uniq.slice(0, 8).join(' | '));
console.log('url now :', page.url().replace(BASE, ''));

const store = await page.evaluate(() => ({
  kisanexus_token: !!localStorage.getItem('kisanexus_token'),
  kn_token: !!localStorage.getItem('kn_token'),
  kn_user: !!localStorage.getItem('kn_user'),
}));
console.log('session after:', JSON.stringify(store));

check('dead session is cleared', !store.kisanexus_token && !store.kn_token && !store.kn_user, JSON.stringify(store));
check('user is sent to /login', page.url().includes('/login'), page.url().replace(BASE, ''));
check('401s do not repeat endlessly', n401.length <= 12, `401s=${n401.length}`);

// ---- now log in for real ----
hits.length = 0;
await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill('farmer@demo.com');
await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(6000);
check('login succeeds after recovery', page.url().includes('/farmer/dashboard'), page.url().replace(BASE, ''));

hits.length = 0;
await page.goto(`${BASE}/farmer/logistics`, { waitUntil: 'domcontentloaded', timeout: 90000 });
await page.waitForTimeout(9000);
const rows = await page.evaluate(() => document.querySelectorAll('table tbody tr').length);
const bad = hits.filter((h) => h.status >= 400 && !h.path.includes('/auth/me'));
console.log('\nafter login — logistics calls:', hits.length, '| non-2xx (excl. probe):', bad.length);
if (bad.length) console.log('  ', [...new Set(bad.map((b) => `${b.status} ${b.path}`))].join(' | '));
check('logistics page has no 401s when signed in', bad.length === 0, `${bad.length} errors`);
check('logistics renders data', rows > 0, `rows=${rows}`);

await page.screenshot({ path: '_shots/_fix-logistics.png' });
await close(page);

const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed ====`);
for (const f of failed) console.log(` FAIL ${f.l}: ${f.d}`);
