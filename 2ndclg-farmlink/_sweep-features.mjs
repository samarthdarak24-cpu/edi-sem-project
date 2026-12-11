// Sweep EVERY sidebar feature route for every role and report:
//   - API responses that are not 2xx (401 / 403 / 404 / 500)
//   - whether the page actually rendered content or a 403/blank
import { launch, goto, pageHealth, close, BASE } from './_harness.mjs';

const ROUTES = {
  BUYER: ['/buyer/dashboard','/buyer/marketplace','/buyer/requirements','/buyer/orders','/buyer/suppliers','/buyer/payments','/buyer/quality','/buyer/traceability','/buyer/blockchain','/buyer/ai-insights'],
  FARMER: ['/farmer/dashboard','/farmer/produce','/farmer/farm','/farmer/orders','/farmer/payments','/farmer/price','/farmer/quality-verify','/farmer/traceability','/farmer/logistics','/farmer/schemes','/farmer/ai-intelligence'],
  FPO: ['/fpo/dashboard','/fpo/farmers','/fpo/inventory','/fpo/produce','/fpo/marketplace','/fpo/orders','/fpo/payments','/fpo/quality','/fpo/logistics','/fpo/analytics','/fpo/blockchain','/fpo/ai-insights'],
  ADMIN: ['/admin/dashboard','/admin/users','/admin/farmers','/admin/buyers','/admin/fpos','/admin/produce','/admin/orders','/admin/payments','/admin/settlements','/admin/verification','/admin/mandi','/admin/analytics','/admin/blockchain','/admin/reports','/admin/schemes'],
};

const EMAIL = { BUYER: 'buyer@demo.com', FARMER: 'farmer@demo.com', FPO: 'fpo@demo.com', ADMIN: 'admin@demo.com' };

let current = [];
const page = await launch({ viewport: { width: 1440, height: 900 } });
page.on('response', (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) current.push(`${r.status()} ${r.url().replace(BASE, '')}`);
});

async function uiLogin(email) {
  await goto(page, '/login', { wait: 2000 });
  await page.locator('input[placeholder*="Mobile Number or Email"], input[type="email"]').first().fill(email);
  await page.locator('input[placeholder="Password"], input[type="password"]').first().fill('password123');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(4000);
}

const problems = [];

for (const [role, routes] of Object.entries(ROUTES)) {
  console.log(`\n########## ${role} ##########`);
  await uiLogin(EMAIL[role]);

  for (const route of routes) {
    current = [];
    await goto(page, route, { wait: 1800 });
    await page.waitForTimeout(1200);
    const h = await pageHealth(page);
    const rows = await page.evaluate(() => document.querySelectorAll('table tbody tr').length);

    const errs = [...new Set(current)];
    const codes = [...new Set(errs.map((e) => e.split(' ')[0]))];
    const is403 = (h.h1 ?? '').includes('403');
    const blank = h.bodyLen < 400;

    // Ignore the benign unauthenticated session probe.
    const realErrs = errs.filter((e) => !(e.startsWith('401') && e.includes('/auth/me')));

    const status = is403 || blank || realErrs.length ? 'PROBLEM' : 'ok';
    if (status === 'PROBLEM') {
      problems.push({ role, route, h1: h.h1, bodyLen: h.bodyLen, errs: realErrs });
      console.log(`  PROBLEM ${route.padEnd(26)} h1=${JSON.stringify(h.h1)} bodyLen=${h.bodyLen} codes=${codes.join(',')}`);
      if (realErrs.length) console.log(`          ${realErrs.slice(0, 4).join(' | ')}`);
    } else {
      console.log(`  ok      ${route.padEnd(26)} rows=${rows} bodyLen=${h.bodyLen}`);
    }
  }
}

await close(page);
console.log(`\n===== ${problems.length} problem route(s) =====`);
for (const p of problems) console.log(`  ${p.role} ${p.route} — ${p.errs.slice(0, 3).join(', ') || p.h1}`);
