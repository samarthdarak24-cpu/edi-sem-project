// End-to-end regression test for the "401 / 403 / no data" bug.
//
// The failing scenario was: open /login, leave the default FARMER tab selected,
// type a BUYER account, submit. The server used to rewrite that account's role
// to FARMER, so the buyer then 403'd on every /buyer/* page and saw no data.
//
// This drives the real UI form and never touches the role tabs.
import { launch, goto, diag, resetDiag, pageHealth, shot, close, BASE } from './_harness.mjs';

const page = await launch({ viewport: { width: 1440, height: 900 } });
const results = [];
const check = (label, ok, detail = '') => {
  results.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
};

const apiErrors = [];
page.on('response', (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) {
    apiErrors.push(`${r.status()} ${r.url().replace(BASE, '')}`);
  }
});

async function uiLogin(email) {
  await goto(page, '/login', { wait: 2000 });
  const emailBox = page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first();
  const passBox = page.locator('input[placeholder="Password"], input[type="password"]').first();
  await emailBox.fill(email);
  await passBox.fill('password123');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(4500);
  return page.url();
}

const inspect = async () => {
  await page.waitForTimeout(2500);
  const health = await pageHealth(page);
  const counts = await page.evaluate(() => ({
    tableRows: document.querySelectorAll('table tbody tr').length,
    cards: document.querySelectorAll('[class*="card"], [class*="Card"]').length,
    listItems: document.querySelectorAll('li').length,
  }));
  return { ...health, ...counts };
};

// ---------- the regression case: buyer, default tab, via the UI ----------
console.log('=== BUYER via UI login (default tab left alone) ===');
let url = await uiLogin('buyer@demo.com');
// Reset AFTER login: the unauthenticated /login page legitimately probes
// /api/auth/me and gets a 401 — that is the "am I signed in?" check, not a bug.
apiErrors.length = 0;
check('buyer lands on /buyer/dashboard', url.includes('/buyer/dashboard'), url.replace(BASE, ''));
const stored = await page.evaluate(() => {
  const raw = localStorage.getItem('kn_user');
  return raw ? JSON.parse(raw) : null;
});
check('stored session role is BUYER', stored?.role === 'BUYER', `role=${stored?.role}`);
await shot(page, '_fix-buyer-dashboard');

let h = await inspect();
check('buyer dashboard shows content', h.bodyLen > 800, `bodyLen=${h.bodyLen}`);
check('buyer dashboard shows data rows/cards', h.tableRows + h.cards > 0, `rows=${h.tableRows} cards=${h.cards} li=${h.listItems}`);
check('buyer dashboard has no 403', !h.h1?.includes('403'), `h1=${JSON.stringify(h.h1)}`);
check('buyer dashboard has no API errors', apiErrors.length === 0, apiErrors.slice(0, 4).join(', '));

// buyer orders page
apiErrors.length = 0;
await goto(page, '/buyer/orders', { wait: 3500 });
h = await inspect();
check('buyer orders page renders', !h.h1?.includes('403'), `h1=${JSON.stringify(h.h1)} bodyLen=${h.bodyLen}`);
check('buyer orders shows rows', h.tableRows > 0, `rows=${h.tableRows} cards=${h.cards}`);
check('buyer orders no API errors', apiErrors.length === 0, apiErrors.slice(0, 4).join(', '));
await shot(page, '_fix-buyer-orders');

// ---------- farmer + fpo + admin still work ----------
for (const [email, prefix, role] of [
  ['farmer@demo.com', '/farmer/dashboard', 'FARMER'],
  ['fpo@demo.com', '/fpo/dashboard', 'FPO'],
  ['admin@demo.com', '/admin/dashboard', 'ADMIN'],
]) {
  console.log(`\n=== ${role} via UI login ===`);
  apiErrors.length = 0;
  const u = await uiLogin(email);
  const s = await page.evaluate(() => {
    const raw = localStorage.getItem('kn_user');
    return raw ? JSON.parse(raw) : null;
  });
  check(`${role} role preserved`, s?.role === role, `role=${s?.role}`);
  check(`${role} lands on own dashboard`, u.includes(prefix), u.replace(BASE, ''));
  h = await inspect();
  check(`${role} dashboard renders`, h.bodyLen > 500, `bodyLen=${h.bodyLen} h1=${JSON.stringify(h.h1)}`);
  check(`${role} not 403`, !h.h1?.includes('403'), `h1=${JSON.stringify(h.h1)}`);
  await shot(page, `_fix-${role.toLowerCase()}`);
}

await close(page);
const failed = results.filter((r) => !r.ok);
console.log(`\n==== ${results.length - failed.length}/${results.length} checks passed ====`);
for (const f of failed) console.log(` FAIL ${f.label}: ${f.detail}`);
process.exit(failed.length ? 1 : 0);
