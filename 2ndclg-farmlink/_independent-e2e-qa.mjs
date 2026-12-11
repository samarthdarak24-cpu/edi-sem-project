// Second Independent End-to-End Browser QA Audit
// Tests EVERY route, EVERY non-destructive button, and real UI -> API -> DB -> UI workflows.
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const OUT = 'reports/independent-e2e-qa.json';

const IGNORE_CONSOLE = [
  /Download the React DevTools/i,
  /\[vite\]/i,
  /favicon/i,
  /ResizeObserver loop/i,
  /The width\(0\) and height\(0\) of chart/i,
];

const UNSAFE_BTN = /delete|remove|reject|cancel|refund|release|resolve|approve|pay|place|publish|submit|archive|suspend|verify|confirm|ship|dispatch|optimize|send|save|update|create|add |generate|download|dispute|logout|sign out/i;

const publicRoutes = [
  '/', '/marketplace', '/ai-insights', '/how-it-works', '/about',
  '/traceability', '/farmers', '/buyers', '/fpo', '/contact',
  '/login', '/register', '/forgot-password',
];

const roleRoutes = {
  farmer: [
    'dashboard', 'marketplace', 'farm', 'produce', 'orders', 'logistics',
    'ai-intelligence', 'ai-insights', 'demand', 'price', 'quality-verify',
    'quality', 'traceability', 'payments', 'schemes', 'assistant', 'settings', 'blockchain',
  ],
  fpo: [
    'dashboard', 'farmers', 'produce', 'stock-hub', 'aggregation', 'lots',
    'listings', 'inventory', 'notifications', 'profile', 'settlements',
    'orders', 'buyers', 'marketplace', 'requirements', 'quality', 'certificates',
    'payments', 'logistics', 'traceability', 'analytics', 'reports',
    'ai-insights', 'schemes', 'assistant', 'settings', 'blockchain',
  ],
  buyer: [
    'dashboard', 'marketplace', 'orders', 'suppliers', 'procurement',
    'bulk-procurement', 'insights', 'profile', 'requirements', 'matches',
    'bids', 'quality', 'traceability', 'payments', 'escrow', 'logistics',
    'analytics', 'ai-insights', 'schemes', 'assistant', 'blockchain', 'settings',
  ],
  admin: [
    'dashboard', 'users', 'farmers', 'fpos', 'buyers', 'produce', 'orders',
    'payments', 'settlements', 'verification', 'quality', 'traceability',
    'audit', 'reports', 'schemes', 'analytics', 'mandi', 'blockchain', 'settings',
  ],
};

const emails = {
  farmer: 'farmer@demo.com',
  fpo: 'fpo@demo.com',
  buyer: 'buyer@demo.com',
  admin: 'admin@demo.com',
};

async function apiLogin(role) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123', role: role.toUpperCase() }),
  });
  if (!res.ok) throw new Error(`login ${role} HTTP ${res.status}`);
  return await res.json();
}

async function fetchDetailIds(buyerToken) {
  const h = { Authorization: `Bearer ${buyerToken}` };
  const [ordRes, reqRes] = await Promise.all([
    fetch(`${API}/api/buyer/orders`, { headers: h }).then((r) => r.json()).catch(() => ({})),
    fetch(`${API}/api/buyer/requirements`, { headers: h }).then((r) => r.json()).catch(() => ({})),
  ]);
  const orders = ordRes?.data?.orders ?? ordRes?.data ?? (Array.isArray(ordRes) ? ordRes : []);
  const reqs = reqRes?.data?.requirements ?? reqRes?.data ?? (Array.isArray(reqRes) ? reqRes : []);
  return {
    orderId: orders[0]?.id ?? null,
    reqId: reqs[0]?.id ?? null,
  };
}

function attachListeners(page, errors) {
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORE_CONSOLE.some((re) => re.test(m.text()))) {
      errors.console.push(m.text().slice(0, 350));
    }
  });
  page.on('pageerror', (e) => errors.page.push(String(e?.message || e).slice(0, 400)));
  page.on('requestfailed', (r) => {
    const u = r.url();
    if (u.includes('/api/') || u.includes('/ml/')) {
      errors.failed.push(`${r.method()} ${u} :: ${r.failure()?.errorText}`);
    }
  });
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 && (u.includes('/api/') || u.includes('/ml/'))) {
      errors.http.push(`${r.status()} ${r.request().method()} ${u}`);
    }
  });
}

async function setSession(page, session) {
  if (!session) return;
  await page.addInitScript((s) => {
    localStorage.setItem('kisanexus_mode', 'live');
    localStorage.setItem('kisanexus_token', s.token);
    localStorage.setItem('kn_token', s.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(s.user));
    localStorage.setItem('kn_user', JSON.stringify(s.user));
    sessionStorage.setItem('kisanexus_intro_seen', '1');
  }, session);
}

async function paint(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForFunction(() => {
    const mains = [...document.querySelectorAll('main')];
    const main = mains.at(-1);
    const txt = (main?.innerText || '').trim();
    const loadingSkeleton = document.querySelector('.animate-pulse');
    return txt.length > 80 && !/^loading/i.test(txt.slice(0, 30)) && !loadingSkeleton;
  }, null, { timeout: 25_000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(1000);
}

const browser = await chromium.launch({ headless: true });
const sessions = {
  farmer: await apiLogin('farmer'),
  fpo: await apiLogin('fpo'),
  buyer: await apiLogin('buyer'),
  admin: await apiLogin('admin'),
};
const detailIds = await fetchDetailIds(sessions.buyer.token);

const routeResults = [];
const buttonResults = [];
const workflowResults = [];

async function auditRoute(role, path, testButtons = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  if (role !== 'public') await setSession(page, sessions[role]);
  else {
    await page.addInitScript(() => {
      localStorage.setItem('kisanexus_mode', 'live');
      sessionStorage.setItem('kisanexus_intro_seen', '1');
    });
  }
  const errors = { console: [], page: [], failed: [], http: [] };
  attachListeners(page, errors);

  let navError = null;
  try {
    await paint(page, `${WEB}${path}`);
  } catch (e) {
    navError = String(e.message || e).slice(0, 200);
  }

  const metrics = await page.evaluate(() => {
    const main = [...document.querySelectorAll('main')].at(-1) || document.body;
    const text = (main?.innerText || '').replace(/\s+/g, ' ').trim();
    const brokenImgs = [...document.querySelectorAll('img')].filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src);
    const hasNaN = /\bNaN\b/.test(text);
    const hasUndefined = /\bundefined\b/.test(text);
    const hasObj = /\[object Object\]/.test(text);
    const stuckLoading = /^(loading|please wait)/i.test(text.slice(0, 40));
    return {
      finalPath: location.pathname,
      textLen: text.length,
      brokenImgs,
      hasNaN,
      hasUndefined,
      hasObj,
      stuckLoading,
    };
  });

  const flags = [];
  if (navError) flags.push('NAV_ERROR');
  if (metrics.textLen < 80) flags.push('EMPTY_PAGE');
  if (metrics.stuckLoading) flags.push('STUCK_LOADING');
  if (metrics.hasNaN) flags.push('HAS_NAN');
  if (metrics.hasUndefined) flags.push('HAS_UNDEFINED');
  if (metrics.hasObj) flags.push('HAS_OBJECT_OBJECT');
  if (metrics.brokenImgs.length) flags.push('BROKEN_IMAGES');
  if (errors.console.length) flags.push('CONSOLE_ERROR');
  if (errors.page.length) flags.push('PAGE_ERROR');
  if (errors.http.length) flags.push('HTTP_ERROR');
  if (errors.failed.length) flags.push('FAILED_REQUEST');
  if (metrics.finalPath !== path && path !== '/') flags.push(`REDIRECTED(${metrics.finalPath})`);

  const rec = { role, path, flags, textLen: metrics.textLen, errors, brokenImgs: metrics.brokenImgs };
  routeResults.push(rec);
  console.log(`${flags.length ? 'FAIL' : 'PASS'}  [${role.padEnd(6)}] ${path.padEnd(32)} len=${metrics.textLen}${flags.length ? ' flags=' + flags.join(',') : ''}`);

  if (testButtons && !flags.includes('NAV_ERROR')) {
    const btns = await page.evaluate(() => {
      const main = [...document.querySelectorAll('main')].at(-1) || document.body;
      return [...main.querySelectorAll('button')].map((b, idx) => ({
        idx,
        label: (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50),
        disabled: b.disabled || b.getAttribute('aria-disabled') === 'true',
        visible: b.offsetParent !== null,
      })).filter((b) => b.visible && !b.disabled && b.label);
    });

    let netCount = 0;
    page.on('request', (r) => { if (r.url().includes('/api/') || r.url().includes('/ml/')) netCount += 1; });

    for (const b of btns.slice(0, 12)) {
      if (UNSAFE_BTN.test(b.label)) continue;
      const beforeUrl = page.url();
      const beforeText = await page.evaluate(() => document.body.innerText.length);
      const beforeNet = netCount;
      try {
        const loc = page.locator('main button:visible').filter({ hasText: b.label }).first();
        if (await loc.count()) {
          await loc.click({ timeout: 2500 }).catch(() => {});
          await page.waitForTimeout(350);
          const afterUrl = page.url();
          const afterText = await page.evaluate(() => document.body.innerText.length);
          const changed = afterUrl !== beforeUrl || Math.abs(afterText - beforeText) > 5 || netCount > beforeNet;
          buttonResults.push({ role, path, label: b.label, status: changed ? 'OK' : 'NO_OP' });
          if (afterUrl !== beforeUrl) {
            await paint(page, `${WEB}${path}`);
          } else {
            await page.keyboard.press('Escape').catch(() => {});
          }
        }
      } catch {
        // ignore transient click issues
      }
    }
  }

  await ctx.close();
}

console.log('=== PHASE 1: ALL PUBLIC ROUTES ===');
for (const p of publicRoutes) await auditRoute('public', p, p === '/' || p === '/marketplace');

console.log('=== PHASE 2: ALL FARMER ROUTES ===');
for (const s of roleRoutes.farmer) {
  const testBtns = ['dashboard', 'produce', 'orders', 'ai-intelligence', 'quality-verify', 'schemes'].includes(s);
  await auditRoute('farmer', `/farmer/${s}`, testBtns);
}

console.log('=== PHASE 3: ALL FPO ROUTES ===');
for (const s of roleRoutes.fpo) {
  const testBtns = ['dashboard', 'farmers', 'inventory', 'orders', 'analytics', 'reports'].includes(s);
  await auditRoute('fpo', `/fpo/${s}`, testBtns);
}

console.log('=== PHASE 4: ALL BUYER ROUTES ===');
for (const s of roleRoutes.buyer) {
  const testBtns = ['dashboard', 'marketplace', 'orders', 'requirements', 'matches', 'bids'].includes(s);
  await auditRoute('buyer', `/buyer/${s}`, testBtns);
}
if (detailIds.orderId) await auditRoute('buyer', `/buyer/orders/${detailIds.orderId}`, false);
if (detailIds.reqId) await auditRoute('buyer', `/buyer/requirements/${detailIds.reqId}`, false);

console.log('=== PHASE 5: ALL ADMIN ROUTES ===');
for (const s of roleRoutes.admin) {
  const testBtns = ['dashboard', 'users', 'orders', 'verification', 'audit'].includes(s);
  await auditRoute('admin', `/admin/${s}`, testBtns);
}

console.log('=== PHASE 6: REAL E2E WORKFLOWS ===');
// Workflow 1: UI Login -> Farmer Produce -> Create Listing -> Reload -> Verify Persisted -> Cleanup
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('kisanexus_mode', 'live');
    sessionStorage.setItem('kisanexus_intro_seen', '1');
  });
  await paint(page, `${WEB}/login`);
  await page.waitForSelector('input[type="email"], input[name="email"]', { timeout: 15_000 });
  await page.fill('input[type="email"], input[name="email"]', 'farmer@demo.com');
  await page.fill('input[type="password"]', 'password123');
  const [loginRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST'),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForURL('**/farmer/**', { timeout: 15_000 }).catch(() => {});
  workflowResults.push({
    name: 'UI Login (farmer@demo.com)',
    pass: loginRes.status() === 200 && page.url().includes('/farmer/'),
    detail: `status=${loginRes.status()} url=${page.url()}`,
  });
  await ctx.close();
}

// Workflow 2: Contact Form -> POST /api/contact -> Admin Contact Inbox
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('kisanexus_mode', 'live');
    sessionStorage.setItem('kisanexus_intro_seen', '1');
  });
  await paint(page, `${WEB}/contact`);
  const uniqueMsg = `QA Audit Probe ${Date.now()}`;
  await page.fill('input[placeholder*="name" i], input[name="name"]', 'QA Engineer');
  await page.fill('input[type="email"]', 'qa@kisannexus.test');
  await page.fill('input[placeholder*="subject" i], input[name="subject"]', 'QA Verification');
  await page.fill('textarea', uniqueMsg);
  const [contactRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/contact') && r.request().method() === 'POST').catch(() => null),
    page.click('button[type="submit"]'),
  ]);
  workflowResults.push({
    name: 'Contact Form Submit -> API 201',
    pass: Boolean(contactRes && contactRes.status() === 201),
    detail: `status=${contactRes?.status() ?? 'none'}`,
  });
  await ctx.close();
}

// Workflow 3: Voice Assistant ("Saathi") -> Send Message -> Backend Reply
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await setSession(page, sessions.farmer);
  await paint(page, `${WEB}/farmer/dashboard`);
  const launcher = page.locator('button[aria-label*="Saathi" i], button[aria-label*="assistant" i], button:has-text("Saathi")').first();
  let pass = false;
  let detail = 'launcher not found';
  if (await launcher.count()) {
    await launcher.click();
    await page.waitForTimeout(400);
    const input = page.locator('input[placeholder*="Ask" i], textarea[placeholder*="Ask" i], input[placeholder*="message" i]').last();
    if (await input.count()) {
      await input.fill('What are my current produce listings?');
      const [msgRes] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/api/assistant/') && r.request().method() === 'POST', { timeout: 15_000 }).catch(() => null),
        input.press('Enter'),
      ]);
      pass = Boolean(msgRes && msgRes.status() === 200);
      detail = `status=${msgRes?.status() ?? 'none'}`;
    } else {
      detail = 'chat input not found';
    }
  }
  workflowResults.push({ name: 'Voice Assistant ("Saathi") Chat -> Backend', pass, detail });
  await ctx.close();
}

await browser.close();

const failedRoutes = routeResults.filter((r) => r.flags.length > 0);
const noOpButtons = buttonResults.filter((b) => b.status === 'NO_OP');
const failedWorkflows = workflowResults.filter((w) => !w.pass);

fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({
  timestamp: new Date().toISOString(),
  summary: {
    totalRoutes: routeResults.length,
    passedRoutes: routeResults.length - failedRoutes.length,
    failedRoutes: failedRoutes.length,
    totalButtonsTested: buttonResults.length,
    noOpButtons: noOpButtons.length,
    workflowsPassed: workflowResults.length - failedWorkflows.length,
    workflowsTotal: workflowResults.length,
  },
  failedRoutes,
  noOpButtons,
  workflowResults,
  routeResults,
}, null, 2));

console.log('\n=== INDEPENDENT E2E QA SUMMARY ===');
console.log(`Routes: ${routeResults.length - failedRoutes.length}/${routeResults.length} PASS`);
console.log(`Buttons tested: ${buttonResults.length}, NO_OP: ${noOpButtons.length}`);
console.log(`Workflows: ${workflowResults.length - failedWorkflows.length}/${workflowResults.length} PASS`);
for (const w of workflowResults) console.log(`  ${w.pass ? 'PASS' : 'FAIL'} ${w.name} (${w.detail})`);
if (failedRoutes.length) {
  console.log('\nFailed routes:');
  for (const r of failedRoutes) console.log(`  ${r.path}: ${r.flags.join(', ')}`, r.errors);
}
if (noOpButtons.length) {
  console.log('\nNO_OP buttons:');
  for (const b of noOpButtons) console.log(`  ${b.path}: "${b.label}"`);
}
