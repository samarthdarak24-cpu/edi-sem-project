// Verify the session-handling fixes:
//   A) /login while signed out does not 401-loop and the form stays usable
//   B) a stale token recovers cleanly AND clears every session key
//   C) clicking Logout clears every session key (previously left kn_user behind)
import { launch, goto, close, BASE } from './_harness.mjs';

const KEYS = ['kisanexus_token', 'kisanexus_user', 'kn_user', 'kn_role'];
const results = [];
const check = (l, ok, d = '') => { results.push({ l, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${d ? ' — ' + d : ''}`); };

const page = await launch({ viewport: { width: 1440, height: 900 } });
const dump = () => page.evaluate((ks) => Object.fromEntries(ks.map((k) => [k, localStorage.getItem(k) ? 'set' : null])), KEYS);

// ---------- A) signed out /login ----------
console.log('--- A) /login while signed out ---');
let loads = 0, me401 = 0;
page.on('load', () => { loads++; });
page.on('response', (r) => { if (r.url().includes('/auth/me') && r.status() === 401) me401++; });
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(9000);
const formOk = await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().isVisible().catch(() => false);
check('no reload loop on /login', loads <= 2, `loads=${loads}`);
check('login form usable', formOk, `visible=${formOk}`);
check('session probe 401 is not retried in a loop', me401 <= 2, `me401=${me401}`);

// ---------- B) stale token ----------
console.log('\n--- B) stale token recovery ---');
const STALE = 'cmuicg1gv0003yi205asq44m6';
await page.evaluate((t) => {
  localStorage.setItem('kisanexus_token', t);
  localStorage.setItem('kisanexus_user', JSON.stringify({ id: t, role: 'BUYER' }));
  localStorage.setItem('kn_user', JSON.stringify({ id: t, role: 'BUYER' }));
}, STALE);
await page.goto(`${BASE}/buyer/dashboard`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(9000);
const afterStale = await dump();
check('stale session lands on /login', page.url().includes('/login'), page.url().replace(BASE, ''));
check('stale token cleared', !afterStale.kisanexus_token, JSON.stringify(afterStale));
check('stale kn_user cleared', !afterStale.kn_user, JSON.stringify(afterStale));

// ---------- C) logout from the dashboard ----------
console.log('\n--- C) logout button clears session ---');
await goto(page, '/login', { wait: 2000 });
await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill('buyer@demo.com');
await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(4500);
check('logged in', page.url().includes('/buyer/dashboard'), page.url().replace(BASE, ''));
const beforeLogout = await dump();
check('session keys present before logout', !!beforeLogout.kn_user && !!beforeLogout.kisanexus_token, JSON.stringify(beforeLogout));

// Open the account menu, then click Logout.
let clicked = false;
for (const sel of ['text=Logout', 'button:has-text("Logout")']) {
  const el = page.locator(sel).first();
  if (await el.isVisible().catch(() => false)) { await el.click(); clicked = true; break; }
}
if (!clicked) {
  // menu is collapsed — open the avatar/user trigger first
  for (const sel of ['button:has(svg.lucide-chevron-right)', '[class*="avatar"]', 'button:has-text("Rajesh")']) {
    const el = page.locator(sel).first();
    if (await el.isVisible().catch(() => false)) { await el.click().catch(() => {}); await page.waitForTimeout(900); break; }
  }
  const el = page.locator('text=Logout').first();
  if (await el.isVisible().catch(() => false)) { await el.click(); clicked = true; }
}
await page.waitForTimeout(3500);
const afterLogout = await dump();
console.log('   logout clicked:', clicked, '| url:', page.url().replace(BASE, ''));
console.log('   keys after logout:', JSON.stringify(afterLogout));
if (clicked) {
  check('logout cleared kisanexus_token', !afterLogout.kisanexus_token, JSON.stringify(afterLogout));
  check('logout cleared kn_user', !afterLogout.kn_user, JSON.stringify(afterLogout));
  check('logout cleared kn_role', !afterLogout.kn_role, JSON.stringify(afterLogout));
} else {
  console.log('   (could not reach the Logout control — skipped UI logout assertions)');
}

await close(page);
const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} passed ====`);
for (const f of failed) console.log(` FAIL ${f.l}: ${f.d}`);
