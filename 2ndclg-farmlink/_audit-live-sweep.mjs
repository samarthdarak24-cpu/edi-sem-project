// Independent live audit sweep for the Vite + Express runtime.
// Logs in through the real API, seeds the session exactly as the UI does,
// then visits every public and role dashboard route while recording:
//   - console errors / uncaught page errors / failed requests
//   - HTTP >=400 for /api and /ml
//   - route guard redirects
//   - empty main content, empty tables, stuck loading
//   - placeholder / broken-data markers in rendered text
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const OUT = 'reports/audit-live-sweep.json';

const publicRoutes = [
  '/', '/marketplace', '/ai-insights', '/how-it-works', '/about',
  '/traceability', '/farmers', '/buyers', '/fpo', '/contact',
  '/login', '/register', '/forgot-password',
];

const roleRoutes = {
  farmer: ['dashboard', 'marketplace', 'farm', 'produce', 'orders', 'logistics',
    'ai-intelligence', 'ai-insights', 'demand', 'price', 'quality-verify', 'quality',
    'traceability', 'payments', 'schemes', 'assistant', 'settings', 'blockchain'],
  fpo: ['dashboard', 'farmers', 'produce', 'stock-hub', 'aggregation', 'lots', 'listings',
    'inventory', 'notifications', 'profile', 'settlements', 'orders', 'buyers',
    'marketplace', 'requirements', 'quality', 'certificates', 'payments', 'logistics',
    'traceability', 'analytics', 'reports', 'ai-insights', 'schemes', 'assistant',
    'settings', 'blockchain'],
  buyer: ['dashboard', 'marketplace', 'orders', 'suppliers', 'procurement',
    'bulk-procurement', 'insights', 'profile', 'requirements', 'matches', 'bids',
    'quality', 'traceability', 'payments', 'escrow', 'logistics', 'analytics',
    'ai-insights', 'schemes', 'assistant', 'blockchain', 'settings'],
  admin: ['dashboard', 'users', 'farmers', 'fpos', 'buyers', 'produce', 'orders',
    'payments', 'settlements', 'verification', 'quality', 'traceability', 'audit',
    'reports', 'schemes', 'analytics', 'mandi', 'blockchain', 'settings'],
};

const emails = {
  farmer: 'farmer@demo.com', fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com', admin: 'admin@demo.com',
};

const IGNORE_CONSOLE = [
  /Download the React DevTools/i,
  /\[vite\]/i,
  /favicon/i,
  /ResizeObserver loop/i,
];

async function apiLogin(role) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123' }),
  });
  if (!res.ok) throw new Error(`login ${role} HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.token || !data.user) throw new Error(`login ${role} missing token/user`);
  return data;
}

const browser = await chromium.launch({ headless: true });
const results = [];

async function visit(page, url, role, meta = {}) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const httpErrors = [];
  const bad = [];

  const onConsole = (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (IGNORE_CONSOLE.some((re) => re.test(text))) return;
    consoleErrors.push(text.slice(0, 500));
  };
  const onPageError = (err) => pageErrors.push(String(err?.stack || err).slice(0, 800));
  const onFailed = (req) => {
    const u = req.url();
    if (!u.includes('/api/') && !u.includes('/ml/')) return;
    failedRequests.push(`${req.method()} ${u} :: ${req.failure()?.errorText ?? 'failed'}`);
  };
  const onResponse = (res) => {
    const u = res.url();
    if (res.status() >= 400 && (u.includes('/api/') || u.includes('/ml/'))) {
      httpErrors.push(`${res.status()} ${res.request().method()} ${u}`);
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('requestfailed', onFailed);
  page.on('response', onResponse);

  let navigationError = null;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  } catch (err) {
    navigationError = String(err?.message || err).slice(0, 500);
  }

  const painted = () => {
    const mains = [...document.querySelectorAll('main')];
    const main = mains[mains.length - 1];
    const text = (main?.innerText || '').trim();
    return text.length > 80 || /login|sign in|register/i.test(document.body.innerText || '');
  };

  try {
    await page.waitForFunction(painted, null, { timeout: 25_000, polling: 250 });
  } catch {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.waitForFunction(painted, null, { timeout: 45_000, polling: 300 });
    } catch { /* measured below */ }
  }

  // Let deferred fetches and lazy chunks settle; networkidle is unusable with
  // the app's long-lived WebSocket, so poll a stable request counter.
  try {
    await page.waitForLoadState('load', { timeout: 15_000 });
  } catch { /* not fatal */ }
  await page.waitForTimeout(1800);

  const measure = await page.evaluate(() => {
    const mains = [...document.querySelectorAll('main')];
    const main = mains[mains.length - 1];
    const text = (main?.innerText || '').replace(/\s+/g, ' ').trim();
    const bodyText = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
    const tables = [...(main?.querySelectorAll('table') ?? [])];
    const rows = tables.reduce((n, t) => n + t.querySelectorAll('tbody tr').length, 0);
    const buttons = [...(main?.querySelectorAll('button') ?? [])];
    return {
      url: location.pathname + location.search,
      title: document.title,
      text: text.slice(0, 1200),
      bodyText: bodyText.slice(0, 2500),
      textLen: text.length,
      tables: tables.length,
      rows,
      buttons: buttons.length,
      disabledButtons: buttons.filter((b) => b.disabled).length,
      stuckLoading: /^(loading|please wait)/i.test(text.slice(0, 40)) || /^\s*Loading…?\s*$/.test(text),
      hasMain: !!main,
    };
  });

  const markers = [];
  const text = `${measure.text} ${measure.bodyText}`;
  for (const [label, re] of [
    ['UNDEFINED_TEXT', /\bundefined\b/i],
    ['NAN_TEXT', /\bNaN\b/],
    ['NULL_TEXT', /\bnull\b(?!\s*(?:set|value))/i],
    ['LOREM', /lorem ipsum/i],
    ['TODO', /\bTODO\b|\bFIXME\b/],
    ['PLACEHOLDER', /coming soon|under construction|not implemented|mock data|demo mode/i],
    ['OBJECT_OBJECT', /\[object Object\]/],
  ]) {
    if (re.test(text)) markers.push(label);
  }

  if (!measure.hasMain || measure.textLen < 80) bad.push('MAIN_EMPTY');
  if (measure.stuckLoading) bad.push('STUCK_LOADING');
  if (measure.tables > 0 && measure.rows === 0) bad.push('EMPTY_TABLE');
  if (consoleErrors.length) bad.push('CONSOLE_ERROR');
  if (pageErrors.length) bad.push('PAGE_ERROR');
  if (httpErrors.length) bad.push('HTTP_ERROR');
  if (navigationError) bad.push('NAV_ERROR');

  const expectedPath = new URL(url).pathname;
  const redirected = measure.url !== expectedPath && !(expectedPath === '/' && measure.url === '/');
  if (redirected) bad.push('REDIRECTED');

  const result = {
    role: role ?? 'public',
    url: expectedPath,
    finalUrl: measure.url,
    status: bad.length ? 'FLAGGED' : 'PASS',
    flags: bad,
    markers,
    textLen: measure.textLen,
    tables: measure.tables,
    rows: measure.rows,
    buttons: measure.buttons,
    disabledButtons: measure.disabledButtons,
    title: measure.title,
    textPreview: measure.text.slice(0, 500),
    consoleErrors: [...new Set(consoleErrors)].slice(0, 10),
    pageErrors: [...new Set(pageErrors)].slice(0, 5),
    failedRequests: [...new Set(failedRequests)].slice(0, 10),
    httpErrors: [...new Set(httpErrors)].slice(0, 10),
    ...meta,
  };

  if (bad.length || markers.length) {
    try {
      const safe = `${role ?? 'public'}-${expectedPath.replace(/[^a-z0-9]+/gi, '_')}`.replace(/^_+|_+$/g, '').slice(0, 80);
      await page.screenshot({ path: `reports/audit-sweep/${safe}.png`, fullPage: false });
    } catch { /* screenshots are best effort */ }
  }

  console.log(
    `${String(role ?? 'public').padEnd(6)} ${expectedPath.padEnd(30)} ` +
    `${bad.length ? 'FLAGGED ' + bad.join(',') : 'PASS'}` +
    `${markers.length ? ' markers=' + markers.join(',') : ''} len=${measure.textLen} tables=${measure.tables}/${measure.rows}`
  );
  results.push(result);
}

fs.mkdirSync('reports/audit-sweep', { recursive: true });

// Public pages, signed out.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(() => localStorage.clear());
  for (const route of publicRoutes) await visit(page, WEB + route, null);
  await page.close();
}

for (const [role, segs] of Object.entries(roleRoutes)) {
  let session;
  try {
    session = await apiLogin(role);
  } catch (err) {
    console.error(`SKIP ${role}: ${err.message}`);
    results.push({ role, url: '(login)', status: 'FLAGGED', flags: ['LOGIN_FAILED'], error: String(err.message) });
    continue;
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript((data) => {
    localStorage.setItem('kisanexus_token', data.token);
    localStorage.setItem('kn_token', data.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(data.user));
    localStorage.setItem('kn_user', JSON.stringify(data.user));
    localStorage.setItem('kn_role', String(data.user.role).toLowerCase());
    localStorage.setItem('kisanexus_mode', 'live');
  }, session);

  for (const seg of segs) await visit(page, `${WEB}/${role}/${seg}`, role);
  await page.close();
}

await browser.close();
fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));

const flagged = results.filter((r) => r.status === 'FLAGGED');
console.log(`\nRESULT: ${results.length - flagged.length}/${results.length} routes clean, ${flagged.length} flagged`);
for (const r of flagged) {
  console.log(`\n${r.role} ${r.url} [${r.flags.join(',')}]${r.markers?.length ? ' markers=' + r.markers.join(',') : ''}`);
  if (r.finalUrl && r.finalUrl !== r.url) console.log(`  -> ${r.finalUrl}`);
  if (r.consoleErrors?.length) console.log('  console:', r.consoleErrors.slice(0, 3).join(' | '));
  if (r.pageErrors?.length) console.log('  page:', r.pageErrors.slice(0, 2).join(' | '));
  if (r.httpErrors?.length) console.log('  http:', r.httpErrors.slice(0, 5).join(' | '));
  if (r.textPreview) console.log('  text:', r.textPreview.slice(0, 180));
}
