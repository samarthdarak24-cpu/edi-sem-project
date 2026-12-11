import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const API = 'http://localhost:3011';
const routes = {
  farmer: ['marketplace','farm','produce','orders','logistics','ai-intelligence','ai-insights','demand','price','quality-verify','traceability','payments','schemes','assistant','settings','blockchain'],
  fpo: ['farmers','produce','stock-hub','aggregation','lots','listings','inventory','notifications','profile','settlements','orders','buyers','marketplace','requirements','quality','certificates','payments','logistics','traceability','analytics','reports','ai-insights','schemes','assistant','settings','blockchain'],
  buyer: ['marketplace','orders','suppliers','procurement','bulk-procurement','insights','profile','requirements','matches','bids','quality','traceability','payments','escrow','logistics','analytics','ai-insights','schemes','assistant','blockchain','settings'],
};
const emails = { farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com' };
const report = [];

for (const [role, segs] of Object.entries(routes)) {
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123' }),
  }).then((r) => r.json());
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kisanexus_mode', 'live');
  }, login);

  for (const seg of segs) {
    await page.goto(`${BASE}/${role}/${seg}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(4200);
    const m = await page.evaluate(() => {
      // App.tsx wraps the whole route tree in <main>; DashboardLayout adds the
      // real content <main>. Use the innermost/last one.
      const mains = document.querySelectorAll('main');
      const main = mains[mains.length - 1] ?? document.querySelector('main');
      const text = (main?.innerText ?? '').replace(/\s+/g, ' ').trim();
      const tables = main?.querySelectorAll('table').length ?? 0;
      const rows = main?.querySelectorAll('table tbody tr').length ?? 0;
      const cards = main?.querySelectorAll('[class*="rounded-2xl"], [class*="rounded-3xl"], [class*="GlassCard"]').length ?? 0;
      const buttons = main?.querySelectorAll('button').length ?? 0;
      const imgs = main?.querySelectorAll('img').length ?? 0;
      return { len: text.length, text: text.slice(0, 800), tables, rows, cards, buttons, imgs };
    });
    const flags = [];
    if (m.len < 200) flags.push('MAIN_EMPTY');
    if (m.tables > 0 && m.rows === 0) flags.push('EMPTY_TABLE');
    if (/No .{0,40}(yet|found|recorded|available)|Nothing to show|No data|0 results|Run .* to see|Pick a .* to see|Select .* to (see|start)/i.test(m.text)) flags.push('PLACEHOLDER');
    report.push({ role, route: `/${role}/${seg}`, flags, ...m });
    console.log(`${role.padEnd(6)} ${seg.padEnd(16)} ${flags.join(',') || 'OK'} mainLen=${m.len} tables=${m.tables}/${m.rows} cards=${m.cards} text="${m.text.slice(0, 120)}"`);
  }
  await browser.close();
}
fs.writeFileSync('reports/main-content-audit.json', JSON.stringify(report, null, 2));
console.log('\nFLAGGED:');
for (const r of report.filter((x) => x.flags.length)) console.log(r.route, r.flags.join(','), 'mainLen=' + r.len, '::', r.text.slice(0, 180));
