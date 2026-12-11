import { launch, loginViaApi, diag, resetDiag, BASE } from './_harness.mjs';

const ROUTES = {
  farmer: ['/farmer/dashboard','/farmer/farm','/farmer/produce','/farmer/marketplace','/farmer/demand','/farmer/price','/farmer/quality-verify','/farmer/orders','/farmer/payments','/farmer/logistics','/farmer/traceability','/farmer/schemes','/farmer/settings'],
  fpo: ['/fpo/dashboard','/fpo/farmers','/fpo/inventory','/fpo/stock-hub','/fpo/quality','/fpo/marketplace','/fpo/requirements','/fpo/orders','/fpo/logistics','/fpo/payments','/fpo/traceability','/fpo/analytics','/fpo/settings'],
  buyer: ['/buyer/dashboard','/buyer/marketplace','/buyer/requirements','/buyer/orders','/buyer/payments','/buyer/logistics','/buyer/quality','/buyer/traceability','/buyer/suppliers','/buyer/settings'],
  admin: ['/admin/dashboard','/admin/users','/admin/fpos','/admin/buyers','/admin/orders','/admin/payments','/admin/quality','/admin/traceability','/admin/reports','/admin/audit'],
};

const CREDS = {
  farmer: ['farmer@demo.com','FARMER'],
  fpo: ['fpo@demo.com','FPO'],
  buyer: ['buyer@demo.com','BUYER'],
  admin: ['admin@demo.com','ADMIN'],
};

const page = await launch();
let tot = 0;
let warn = 0;

for (const role of Object.keys(ROUTES)) {
  const routes = ROUTES[role];
  const email = CREDS[role][0];
  const r = CREDS[role][1];
  await loginViaApi(page, email, 'password123', r);
  console.log('\n======== ' + role.toUpperCase() + ' (' + email + ') ========');
  for (const route of routes) {
    resetDiag(page);
    tot++;
    try {
      await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => (document.getElementById('root')?.innerHTML.length ?? 0) > 400, null, { timeout: 25000, polling: 200 }).catch(() => {});
      await page.waitForTimeout(1800);
      const info = await page.evaluate(() => {
        const txt = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
        return {
          len: txt.length,
          h1: (document.querySelector('h1')?.innerText?.trim() ?? '').slice(0, 28) || null,
          undef: (txt.match(/\bundefined\b/gi) || []).length,
          nan: (txt.match(/\bNaN\b/g) || []).length,
          cards: document.querySelectorAll('.glass-card').length,
          tbl: document.querySelectorAll('table').length,
          recharts: document.querySelectorAll('.recharts-surface').length,
          imgBroken: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
        };
      });
      const d = diag(page);
      const bad = [];
      if (info.undef) bad.push('undefined x' + info.undef);
      if (info.nan) bad.push('NaN x' + info.nan);
      if (d.consoleErrors.length) bad.push('console x' + d.consoleErrors.length);
      if (d.badResponses.length) bad.push('http x' + d.badResponses.length);
      if (d.pageErrors.length) bad.push('pageerr x' + d.pageErrors.length);
      if (info.len < 600) bad.push('THIN(' + info.len + ')');
      if (info.imgBroken) bad.push('img x' + info.imgBroken);
      if (bad.length) warn++;
      console.log(
        (bad.length ? 'WARN ' : '  ok ') + route.padEnd(26) +
        ' len=' + String(info.len).padEnd(6) +
        ' h1=' + String(info.h1).padEnd(30) +
        ' card=' + String(info.cards).padEnd(4) +
        ' tbl=' + String(info.tbl).padEnd(3) +
        ' chart=' + String(info.recharts).padEnd(3) +
        ' ' + bad.join(' ')
      );
      if (d.badResponses.length) console.log('        HTTP :', [...new Set(d.badResponses)].slice(0, 4).join(' | '));
      if (d.consoleErrors.length) console.log('        CON  :', [...new Set(d.consoleErrors)].slice(0, 2).map((s) => s.slice(0, 120)).join(' | '));
      if (d.pageErrors.length) console.log('        PAGE :', [...new Set(d.pageErrors)].slice(0, 2).map((s) => s.slice(0, 120)).join(' | '));
    } catch (e) {
      console.log('THREW ' + route.padEnd(26) + ' ' + e.message.slice(0, 80));
      warn++;
    }
  }
}
console.log('\n===== ' + (tot - warn) + '/' + tot + ' clean, ' + warn + ' with issues =====');
await page.__browser.close();
