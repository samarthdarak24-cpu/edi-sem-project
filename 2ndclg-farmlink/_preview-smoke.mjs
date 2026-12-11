// Smoke-test the PRODUCTION bundle (vite preview :4173), not the dev server.
// Verifies that the built app authenticates through the /api proxy and renders
// real database-backed pages for all three roles.
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:4173';
const API = 'http://127.0.0.1:3011';
const routes = {
  farmer: ['dashboard', 'produce', 'orders', 'payments', 'price', 'quality-verify', 'traceability'],
  fpo: ['dashboard', 'lots', 'inventory', 'orders', 'payments', 'requirements', 'settlements'],
  buyer: ['dashboard', 'marketplace', 'orders', 'suppliers', 'procurement', 'escrow', 'requirements'],
};
const emails = { farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com' };
const results = [];
for (const [role, segs] of Object.entries(routes)) {
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123' }),
  }).then((r) => r.json());
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kisanexus_mode', 'live');
  }, login);
  for (const seg of segs) {
    const bad = [], errs = [];
    page.removeAllListeners('response'); page.removeAllListeners('pageerror');
    page.on('response', (r) => { if (r.status() >= 400 && (r.url().includes('/api/') || r.url().includes('/ml/'))) bad.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => errs.push(String(e?.message ?? e).slice(0, 160)));
    await page.goto(`${BASE}/${role}/${seg}`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    await page.waitForFunction(() => {
      const ms = [...document.querySelectorAll('main')];
      return ms.some((m) => (m.innerText || '').trim().length > 150);
    }, null, { timeout: 40000, polling: 250 }).catch(() => {});
    await page.waitForTimeout(1200);
    const s = await page.evaluate(() => {
      const ms = [...document.querySelectorAll('main')];
      const m = ms[ms.length - 1];
      const t = (m?.innerText || '').replace(/\s+/g, ' ').trim();
      return { len: t.length, h1: document.querySelector('h1')?.innerText?.trim() ?? null, sample: t.slice(0, 100) };
    });
    const ok = s.len >= 200 && !!s.h1 && bad.length === 0 && errs.length === 0;
    results.push({ role, route: `/${role}/${seg}`, ok, ...s, bad, errs });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${role.padEnd(6)} ${seg.padEnd(16)} len=${s.len} h1=${s.h1 ?? '-'} apiBad=${bad.length} errors=${errs.length}`);
  }
  await browser.close();
}
const out = { at: new Date().toISOString(), base: BASE, total: results.length, pass: results.filter((r) => r.ok).length, fail: results.filter((r) => !r.ok).length, results };
fs.writeFileSync('reports/preview-smoke.json', JSON.stringify(out, null, 2));
console.log(`\nPRODUCTION PREVIEW TOTAL ${out.total} | PASS ${out.pass} | FAIL ${out.fail}`);
