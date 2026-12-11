// Independent QA audit (separate from the earlier _audit-live-sweep.mjs).
// Phase 1: visit every route for every role, recording console/network/DB-visible failures.
// Phase 2: click non-destructive buttons on representative pages and verify that
//          each click either changes the DOM or triggers a network request.
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const ONLY_BUTTONS = process.env.AUDIT_PHASE === 'buttons';
const OUT = ONLY_BUTTONS ? 'reports/button-sweep.json' : 'reports/independent-qa-audit.json';
const fsSafe = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 80);

const publicRoutes = [
  '/', '/marketplace', '/ai-insights', '/how-it-works', '/about',
  '/traceability', '/farmers', '/buyers', '/fpo', '/contact',
  '/login', '/register', '/forgot-password',
];
const roleRoutes = {
  farmer: ['dashboard', 'marketplace', 'farm', 'produce', 'orders', 'logistics', 'ai-intelligence', 'ai-insights', 'demand', 'price', 'quality-verify', 'quality', 'traceability', 'payments', 'schemes', 'assistant', 'settings', 'blockchain'],
  fpo: ['dashboard', 'farmers', 'produce', 'stock-hub', 'aggregation', 'lots', 'listings', 'inventory', 'notifications', 'profile', 'settlements', 'orders', 'buyers', 'marketplace', 'requirements', 'quality', 'certificates', 'payments', 'logistics', 'traceability', 'analytics', 'reports', 'ai-insights', 'schemes', 'assistant', 'settings', 'blockchain'],
  buyer: ['dashboard', 'marketplace', 'orders', 'suppliers', 'procurement', 'bulk-procurement', 'insights', 'profile', 'requirements', 'matches', 'bids', 'quality', 'traceability', 'payments', 'escrow', 'logistics', 'analytics', 'ai-insights', 'schemes', 'assistant', 'blockchain', 'settings'],
  admin: ['dashboard', 'users', 'farmers', 'fpos', 'buyers', 'produce', 'orders', 'payments', 'settlements', 'verification', 'quality', 'traceability', 'audit', 'reports', 'schemes', 'analytics', 'mandi', 'blockchain', 'settings'],
};
const detailRoutes = [
  { role: 'buyer', url: '/buyer/orders/cmx2w6uvr000375owu62nevz9' },
  { role: 'buyer', url: '/buyer/requirements/cmx7dqqfw000175ogn9sltxs8' },
];
const emails = {
  farmer: 'farmer@demo.com', fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com', admin: 'admin@demo.com',
};
const IGNORE = [/Download the React DevTools/i, /\[vite\]/i, /favicon/i, /ResizeObserver loop/i];
// Buttons whose real purpose is destructive or a write: tested in the write-flow suite, not by blind clicks.
const UNSAFE = /delete|remove|reject|cancel|refund|release|resolve|approve|pay|place|publish|submit|archive|suspend|verify|confirm|ship|dispatch|optimize|send|save|update|create|add |generate|download|dispute/i;

async function apiLogin(role) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123', role: role.toUpperCase() }),
  });
  if (!res.ok) throw new Error(`login ${role} HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.token || !data.user) throw new Error(`login ${role}: missing token/user`);
  return data;
}

const browser = await chromium.launch({ headless: true });
const results = [];
const buttonResults = [];
fs.mkdirSync('reports/independent-qa', { recursive: true });

function attachListeners(page, errors) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORE.some((re) => re.test(m.text()))) errors.console.push(m.text().slice(0, 400));
  });
  page.on('pageerror', (e) => errors.page.push(String(e?.message || e).slice(0, 500)));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (u.includes('/api/') || u.includes('/ml/')) errors.failed.push(`${r.method()} ${u} :: ${r.failure()?.errorText}`);
  });
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 && (u.includes('/api/') || u.includes('/ml/'))) errors.http.push(`${r.status()} ${r.request().method()} ${u}`);
  });
}

async function paint(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  try {
    await page.waitForFunction(() => {
      const mains = [...document.querySelectorAll('main')];
      return (mains.at(-1)?.innerText || '').trim().length > 80 || /login|sign in|register/i.test(document.body.innerText || '');
    }, null, { timeout: 25_000, polling: 250 });
  } catch {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page.waitForTimeout(3000);
  }
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(1200);
}

async function safeEvaluate(page, fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await page.evaluate(fn); } catch (e) {
      if (attempt === 2) throw e;
      await page.waitForTimeout(1500);
    }
  }
}

async function visit(role, url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await withSession(page, role);
  const errors = { console: [], page: [], failed: [], http: [] };
  attachListeners(page, errors);
  let navError = null;
  try { await paint(page, url); } catch (e) { navError = String(e.message || e).slice(0, 300); }
  const m = await safeEvaluate(page, () => {
    const main = [...document.querySelectorAll('main')].at(-1);
    const text = (main?.innerText || '').replace(/\s+/g, ' ').trim();
    const tables = [...(main?.querySelectorAll('table') ?? [])];
    const buttons = [...(main?.querySelectorAll('button') ?? [])];
    return {
      finalUrl: location.pathname, textLen: text.length, text: text.slice(0, 700),
      tables: tables.length, rows: tables.reduce((n, t) => n + t.querySelectorAll('tbody tr').length, 0),
      buttons: buttons.length,
      buttonLabels: buttons.slice(0, 40).map((b) => (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)),
      stuck: /^(loading|please wait)/i.test(text.slice(0, 40)),
    };
  });
  const flags = [];
  if (navError) flags.push('NAV_ERROR');
  if (!m.textLen || m.textLen < 80) flags.push('MAIN_EMPTY');
  if (m.stuck) flags.push('STUCK_LOADING');
  if (m.tables > 0 && m.rows === 0) flags.push('EMPTY_TABLE');
  if (errors.console.length) flags.push('CONSOLE_ERROR');
  if (errors.page.length) flags.push('PAGE_ERROR');
  if (errors.http.length) flags.push('HTTP_ERROR');
  if (m.finalUrl !== new URL(url).pathname) flags.push('REDIRECTED');
  const markers = [];
  for (const [label, re] of [['UNDEFINED', /\bundefined\b/i], ['NAN', /\bNaN\b/], ['OBJECT_OBJECT', /\[object Object\]/], ['TODO', /\bTODO\b|\bFIXME\b/], ['NOT_IMPLEMENTED', /not implemented|coming soon|under construction/i]]) {
    if (re.test(m.text)) markers.push(label);
  }
  const r = { role, url: new URL(url).pathname, status: flags.length ? 'FLAGGED' : 'PASS', flags, markers, ...m, errors };
  results.push(r);
  if (flags.length) {
    await page.screenshot({ path: `reports/independent-qa/${fsSafe(`${role}-${r.url}`)}.png` }).catch(() => {});
    console.log(`FLAG ${role.padEnd(6)} ${r.url} [${flags.join(',')}] ${errors.http.slice(0, 2).join(' | ')}`);
  }
  await page.close();
  return r;
}

async function sessionFor(role) {
  if (!role) return null;
  if (!sessionFor.cache) sessionFor.cache = {};
  if (!sessionFor.cache[role]) sessionFor.cache[role] = await apiLogin(role);
  return sessionFor.cache[role];
}

async function withSession(page, role) {
  const s = role === 'public' ? null : await sessionFor(role);
  if (!s) { await page.addInitScript(() => localStorage.clear()); return; }
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kn_user', JSON.stringify(d.user));
    localStorage.setItem('kn_role', String(d.user.role).toLowerCase());
    localStorage.setItem('kisanexus_mode', 'live');
  }, s);
}

if (!ONLY_BUTTONS) {
  console.log('PHASE 1: route sweep');
  for (const route of publicRoutes) await visit('public', WEB + route);
  for (const [role, segs] of Object.entries(roleRoutes)) {
    for (const seg of segs) await visit(role, `${WEB}/${role}/${seg}`);
  }
  for (const d of detailRoutes) await visit(d.role, WEB + d.url);
}

console.log('PHASE 2: non-destructive button click check');
const buttonTargets = [
  ['public', '/'], ['public', '/marketplace'], ['public', '/ai-insights'], ['public', '/contact'],
  ['farmer', '/farmer/dashboard'], ['farmer', '/farmer/orders'], ['farmer', '/farmer/produce'],
  ['fpo', '/fpo/dashboard'], ['fpo', '/fpo/inventory'], ['fpo', '/fpo/orders'],
  ['buyer', '/buyer/dashboard'], ['buyer', '/buyer/orders'], ['buyer', '/buyer/requirements'],
  ['admin', '/admin/dashboard'], ['admin', '/admin/orders'], ['admin', '/admin/verification'],
];
for (const [role, url] of buttonTargets) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await withSession(page, role);
  const errors = { console: [], page: [], failed: [], http: [] };
  attachListeners(page, errors);
  let downloads = 0;
  const onDownload = () => { downloads += 1; };
  page.on('download', onDownload);
  try { await paint(page, WEB + url); } catch { await page.close(); continue; }
  const candidates = await page.evaluate((unsafe) => {
    const main = [...document.querySelectorAll('main')].at(-1);
    return [...(main?.querySelectorAll('button') ?? [])]
      .map((b, i) => ({ i, label: (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim(), disabled: b.disabled }))
      .filter((b) => b.label && !b.disabled && !new RegExp(unsafe, 'i').test(b.label))
      .slice(0, 4);
  }, UNSAFE.source);
  for (const c of candidates) {
    const before = await page.evaluate(() => {
      const main = [...document.querySelectorAll('main')].at(-1);
      return { html: main?.innerHTML?.length ?? 0, text: main?.innerText?.length ?? 0, url: location.pathname };
    });
    const callsBefore = errors.http.length + errors.failed.length;
    const downloadsBefore = downloads;
    let clicked = true;
    try {
      await page.locator('main button').nth(c.i).click({ timeout: 4000, force: true });
    } catch { clicked = false; }
    await page.waitForTimeout(700);
    const after = await page.evaluate(() => {
      const main = [...document.querySelectorAll('main')].at(-1);
      return { html: main?.innerHTML?.length ?? 0, text: main?.innerText?.length ?? 0, url: location.pathname };
    });
    const changed = after.html !== before.html || after.text !== before.text || after.url !== before.url;
    const requested = errors.http.length + errors.failed.length > callsBefore;
    const downloaded = downloads > downloadsBefore;
    const r = { role, url, label: c.label, clicked, changed, requested, downloaded, outcome: clicked && (changed || requested || downloaded) ? 'RESPONSIVE' : 'NO_OP' };
    buttonResults.push(r);
    if (r.outcome === 'NO_OP') console.log(`NO_OP ${role} ${url} :: ${c.label}`);
    // Reset the page so later buttons start from the same state.
    try { await paint(page, WEB + url); } catch { /* next iteration still works */ }
  }
  await page.close();
}

await browser.close();
fs.writeFileSync(OUT, JSON.stringify({
  generatedAt: new Date().toISOString(),
  phase1: { total: results.length, flagged: results.filter((r) => r.status === 'FLAGGED').length, results },
  phase2: { total: buttonResults.length, noOp: buttonResults.filter((b) => b.outcome === 'NO_OP').length, results: buttonResults },
}, null, 2));
const f = results.filter((r) => r.status === 'FLAGGED').length;
const n = buttonResults.filter((b) => b.outcome === 'NO_OP').length;
console.log(`\nRESULT phase1: ${results.length - f}/${results.length} routes clean; phase2: ${buttonResults.length - n}/${buttonResults.length} buttons responsive`);
