import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = 'http://localhost:5173';
const API = 'http://localhost:3011';
const routes = {
  farmer: ['marketplace','farm','produce','orders','logistics','ai-intelligence','ai-insights','demand','price','quality-verify','traceability','payments','schemes','assistant','settings','blockchain'],
  fpo: ['farmers','produce','stock-hub','lots','inventory','orders','buyers','marketplace','requirements','quality','certificates','payments','logistics','traceability','analytics','reports','ai-insights','schemes','assistant','settings','blockchain'],
  buyer: ['marketplace','orders','suppliers','procurement','requirements','matches','bids','quality','traceability','payments','escrow','logistics','analytics','ai-insights','schemes','assistant','blockchain','settings'],
};
const emails = { farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com' };
const results = [];

for (const [role, segs] of Object.entries(routes)) {
  const login = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123' }),
  }).then((r) => r.json());
  if (!login.token) throw new Error(`login failed for ${role}`);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kisanexus_mode', 'live');
  }, login);

  for (const seg of segs) {
    const consoleErrors = [], pageErrors = [], apiBad = [], netFailed = [];
    page.removeAllListeners('console'); page.removeAllListeners('pageerror');
    page.removeAllListeners('response'); page.removeAllListeners('requestfailed');
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/ERR_ABORTED|ERR_FILE_NOT_FOUND|Failed to load resource/.test(t)) return;
      consoleErrors.push(t.slice(0, 200));
    });
    page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e).slice(0, 200)));
    page.on('response', (r) => {
      const u = r.url();
      if (r.status() >= 400 && (u.includes('/api/') || u.includes('/ml/'))) apiBad.push(`${r.status()} ${r.request().method()} ${u.replace(API, '')}`);
    });
    page.on('requestfailed', (r) => {
      const u = r.url();
      if (!u.includes('/api/') && !u.includes('/ml/')) return;
      netFailed.push(`${r.method()} ${u} :: ${r.failure()?.errorText}`);
    });

    const route = `/${role}/${seg}`;
    const started = Date.now();
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => (document.getElementById('root')?.innerHTML.length ?? 0) > 800, null, { timeout: 60000, polling: 200 }).catch(() => {});
    await page.waitForTimeout(3800);

    const state = await page.evaluate(() => {
      const body = document.body?.innerText ?? '';
      return {
        bodyLen: body.length,
        text: body.replace(/\s+/g, ' ').slice(0, 1200),
        h1: document.querySelector('h1')?.innerText?.trim() ?? null,
        hasUndefined: /\bundefined\b/.test(body),
        hasNaN: /\bNaN\b/.test(body),
      };
    });

    const flags = [];
    if (state.bodyLen < 350) flags.push('TOO_SMALL');
    if (!state.h1) flags.push('NO_H1');
    if (/^Loading/i.test(state.text) || /Loading…|Loading\.\.\./.test(state.text)) flags.push('STUCK_LOADING');
    if (state.hasUndefined) flags.push('UNDEFINED');
    if (state.hasNaN) flags.push('NAN');
    if (pageErrors.length) flags.push('PAGE_ERROR');
    if (consoleErrors.length) flags.push('CONSOLE_ERROR');
    if (apiBad.length) flags.push('API_ERROR');
    if (netFailed.length) flags.push('NETWORK_ERROR');

    results.push({
      role, route, flags, h1: state.h1, bodyLen: state.bodyLen,
      durationMs: Date.now() - started,
      pageErrors, consoleErrors, apiBad, netFailed,
      text: state.text.slice(0, 420),
    });
    console.log(`${role.padEnd(6)} ${seg.padEnd(16)} ${flags.join(',') || 'PASS'} len=${state.bodyLen} h1=${state.h1 ?? '-'} apiBad=${apiBad.length}`);
  }
  await browser.close();
}

fs.writeFileSync('reports/e2e-full-verification.json', JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.flags.length);
console.log(`\nTOTAL ${results.length} pages | PASS ${results.length - failed.length} | FAIL ${failed.length}`);
for (const f of failed) console.log(`FAIL ${f.route}: ${f.flags.join(',')} :: ${JSON.stringify(f.apiBad || [])} ${JSON.stringify(f.pageErrors || [])}`);
