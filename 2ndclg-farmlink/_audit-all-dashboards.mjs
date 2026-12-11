import fs from 'node:fs';
import { chromium } from 'playwright';

const routes = {
  farmer: ['marketplace','farm','produce','orders','logistics','ai-intelligence','ai-insights','demand','price','quality-verify','traceability','payments','schemes','assistant','settings','blockchain'],
  fpo: ['farmers','produce','stock-hub','lots','inventory','orders','buyers','marketplace','requirements','quality','certificates','payments','logistics','traceability','analytics','reports','ai-insights','schemes','assistant','settings','blockchain'],
  buyer: ['marketplace','orders','suppliers','procurement','requirements','matches','bids','quality','traceability','payments','escrow','logistics','analytics','ai-insights','schemes','assistant','blockchain','settings'],
};
const emails = { farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com' };
const report = [];

for (const [role, segs] of Object.entries(routes)) {
  const login = await fetch('http://localhost:3011/api/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123' }),
  }).then((r) => r.json());
  if (!login.token) throw new Error(`login failed for ${role}: ${JSON.stringify(login)}`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
  }, login);
  for (const seg of segs) {
    const errors = [], pageErrors = [], bad = [], failed = [];
    page.removeAllListeners('console'); page.removeAllListeners('pageerror');
    page.removeAllListeners('response'); page.removeAllListeners('requestfailed');
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 220)); });
    page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e).slice(0, 220)));
    page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.request().method()} ${r.url().replace('http://localhost:3011', '')}`.slice(0, 280)); });
    page.on('requestfailed', (r) => failed.push(`${r.method()} ${r.url()} :: ${r.failure()?.errorText}`.slice(0, 220)));

    const route = `/${role}/${seg}`;
    await page.goto(`http://localhost:5173${route}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForTimeout(4000);

    const health = await page.evaluate(() => {
      const body = document.body ? document.body.innerText : '';
      return { bodyLen: body.length, hasUndefined: /\bundefined\b/.test(body), hasNaN: /\bNaN\b/.test(body), h1: document.querySelector('h1')?.innerText?.trim() ?? null };
    });
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 700);
    const flags = [];
    if (health.bodyLen < 200) flags.push('EMPTY_PAGE');
    if (/^Loading/i.test(text) || text.includes('Loading…')) flags.push('STUCK_LOADING');
    if (health.hasUndefined) flags.push('UNDEFINED');
    if (health.hasNaN) flags.push('NAN');
    if (/No data|No .* yet|Nothing to show|unavailable|failed/i.test(text)) flags.push('NO_DATA');
    if (/SIMULATED|mock/i.test(text)) flags.push('MOCK');
    if (pageErrors.length || errors.length || bad.length || failed.length) flags.push('RUNTIME');
    report.push({ role, route, flags, h1: health.h1, bodyLen: health.bodyLen, text: text.slice(0, 320), errors: [...new Set([...pageErrors, ...errors])], bad: [...new Set(bad)], failed: [...new Set(failed)] });
    console.log(`${role.padEnd(6)} ${seg.padEnd(16)} ${flags.join(',') || 'OK'} err=${pageErrors.length + errors.length} bad=${bad.length} len=${health.bodyLen}`);
  }
  await browser.close();
}
fs.writeFileSync('reports/dashboard-audit.json', JSON.stringify(report, null, 2));
console.log('report written: reports/dashboard-audit.json');
