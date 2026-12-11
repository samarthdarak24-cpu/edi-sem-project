// Phase 6: Independent E2E Interactive Workflows & Button Audit
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const OUT = 'reports/independent-e2e-workflows.json';

const UNSAFE_BTN = /delete|remove|reject|cancel|refund|release|resolve|approve|pay|place|publish|submit|archive|suspend|verify|confirm|ship|dispatch|optimize|send|save|update|create|add |generate|download|dispute|logout|sign out/i;

async function apiLogin(role) {
  const emails = { farmer: 'farmer@demo.com', fpo: 'fpo@demo.com', buyer: 'buyer@demo.com', admin: 'admin@demo.com' };
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: emails[role], password: 'password123', role: role.toUpperCase() }),
  });
  return await res.json();
}

async function setSession(page, session) {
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
    const txt = (main?.innerText || document.body.innerText || '').trim();
    const loadingSkeleton = document.querySelector('.animate-pulse');
    return txt.length > 80 && !/^loading/i.test(txt.slice(0, 30)) && !loadingSkeleton;
  }, null, { timeout: 25_000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(800);
}

const browser = await chromium.launch({ headless: true });
const sessions = {
  farmer: await apiLogin('farmer'),
  fpo: await apiLogin('fpo'),
  buyer: await apiLogin('buyer'),
  admin: await apiLogin('admin'),
};

const workflows = [];
const buttonAudit = [];

// 1. UI Login Workflow
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('kisanexus_mode', 'live');
    sessionStorage.setItem('kisanexus_intro_seen', '1');
  });
  await paint(page, `${WEB}/login`);
  await page.waitForSelector('input[placeholder*="Email" i]', { timeout: 15_000 });
  await page.fill('input[placeholder*="Email" i]', 'farmer@demo.com');
  await page.fill('input[type="password"]', 'password123');
  const [loginRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/auth/login') && r.request().method() === 'POST'),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForURL('**/farmer/**', { timeout: 15_000 }).catch(() => {});
  const token = await page.evaluate(() => localStorage.getItem('kisanexus_token') || '');
  workflows.push({
    name: 'UI Login (farmer@demo.com)',
    pass: loginRes.status() === 200 && page.url().includes('/farmer/') && token.startsWith('v1.'),
    detail: `status=${loginRes.status()} url=${page.url()} tokenPrefix=${token.slice(0, 3)}`,
  });
  await ctx.close();
}

// 2. Contact Form -> POST /api/contact -> Admin Contact Inbox
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('kisanexus_mode', 'live');
    sessionStorage.setItem('kisanexus_intro_seen', '1');
  });
  await paint(page, `${WEB}/contact`);
  const uniqueMsg = `QA Audit Probe ${Date.now()}`;
  await page.fill('#contact-name', 'QA Engineer');
  await page.fill('#contact-email', 'qa@kisannexus.test');
  await page.fill('#contact-phone', '9876543210');
  await page.fill('#contact-organization', 'QA Lab');
  await page.fill('#contact-message', uniqueMsg);
  const [contactRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/contact') && r.request().method() === 'POST').catch(() => null),
    page.click('button[type="submit"]'),
  ]);
  await ctx.close();

  // Verify in Admin dashboard
  const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const adminPage = await ctxAdmin.newPage();
  await setSession(adminPage, sessions.admin);
  await paint(adminPage, `${WEB}/admin/dashboard`);
  const bodyText = await adminPage.evaluate(() => document.body.innerText);
  workflows.push({
    name: 'Contact Form -> DB -> Admin Inbox',
    pass: Boolean(contactRes && contactRes.status() === 201 && bodyText.includes(uniqueMsg)),
    detail: `status=${contactRes?.status() ?? 'none'} visibleInAdmin=${bodyText.includes(uniqueMsg)}`,
  });
  await ctxAdmin.close();
}

// 3. Farmer Produce Create -> Reload -> Verify -> Cleanup via API
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await setSession(page, sessions.farmer);
  await paint(page, `${WEB}/farmer/produce`);
  const uniqueLoc = `QA-Loc-${Date.now()}`;
  const addBtn = page.locator('button:has-text("Add Produce")').first();
  let pass = false;
  let detail = '';
  if (await addBtn.count()) {
    await addBtn.click();
    await page.waitForTimeout(400);
    await page.fill('input[placeholder*="Nashik" i]', uniqueLoc);
    await page.fill('input[placeholder="2500"]', '250');
    await page.fill('input[placeholder="2800"]', '2800');

    const [createRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/farmer/produce') && r.request().method() === 'POST', { timeout: 10_000 }).catch(() => null),
      page.locator('button:has-text("Publish Produce")').click(),
    ]);
    const createdJson = createRes ? await createRes.json().catch(() => null) : null;
    const createdId = createdJson?.data?.id ?? createdJson?.id ?? null;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await paint(page, `${WEB}/farmer/produce`);
    const persisted = await page.evaluate((v) => document.body.innerText.includes(v), uniqueLoc);
    pass = Boolean(createRes && (createRes.status() === 200 || createRes.status() === 201) && persisted);
    detail = `status=${createRes?.status() ?? 'none'} persisted=${persisted} id=${createdId}`;
    if (createdId) {
      await fetch(`${API}/api/farmer/produce/${createdId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessions.farmer.token}` },
      }).catch(() => {});
    }
  } else {
    detail = 'Add Produce button not found';
  }
  workflows.push({ name: 'Farmer Produce Create -> Reload -> Persist', pass, detail });
  await ctx.close();
}

// 4. Voice Assistant ("Saathi") -> Send Message -> Backend Reply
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
  workflows.push({ name: 'Voice Assistant ("Saathi") Chat -> Backend', pass, detail });
  await ctx.close();
}

// 5. Non-destructive button audit across key pages
const btnPages = [
  { role: 'public', path: '/' },
  { role: 'public', path: '/marketplace' },
  { role: 'farmer', path: '/farmer/dashboard' },
  { role: 'farmer', path: '/farmer/orders' },
  { role: 'fpo', path: '/fpo/dashboard' },
  { role: 'fpo', path: '/fpo/analytics' },
  { role: 'buyer', path: '/buyer/orders' },
  { role: 'admin', path: '/admin/dashboard' },
];

for (const { role, path } of btnPages) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  if (role !== 'public') await setSession(page, sessions[role]);
  else {
    await page.addInitScript(() => {
      localStorage.setItem('kisanexus_mode', 'live');
      sessionStorage.setItem('kisanexus_intro_seen', '1');
    });
  }
  await paint(page, `${WEB}${path}`);
  let netCount = 0;
  page.on('request', (r) => { if (r.url().includes('/api/') || r.url().includes('/ml/')) netCount += 1; });

  const btns = await page.evaluate(() => {
    const main = [...document.querySelectorAll('main')].at(-1) || document.body;
    return [...main.querySelectorAll('button')].map((b) => ({
      label: (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50),
      disabled: b.disabled || b.getAttribute('aria-disabled') === 'true',
      visible: b.offsetParent !== null,
    })).filter((b) => b.visible && !b.disabled && b.label);
  });

  for (const b of btns.slice(0, 10)) {
    if (UNSAFE_BTN.test(b.label)) continue;
    const beforeUrl = page.url();
    const beforeText = await page.evaluate(() => document.body.innerText.length);
    const beforeNet = netCount;
    try {
      const loc = page.locator('main button:visible').filter({ hasText: b.label }).first();
      if (await loc.count()) {
        await loc.click({ timeout: 2500 }).catch(() => {});
        await page.waitForTimeout(900);
        const afterUrl = page.url();
        const afterText = await page.evaluate(() => document.body.innerText.length);
        const changed = afterUrl !== beforeUrl || Math.abs(afterText - beforeText) > 5 || netCount > beforeNet;
        buttonAudit.push({ role, path, label: b.label, status: changed ? 'OK' : 'NO_OP' });
        if (afterUrl !== beforeUrl) await paint(page, `${WEB}${path}`);
        else await page.keyboard.press('Escape').catch(() => {});
      }
    } catch { /* ignore */ }
  }
  await ctx.close();
}

await browser.close();

const noOps = buttonAudit.filter((b) => b.status === 'NO_OP');
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ workflows, buttonAudit, noOps }, null, 2));

console.log('=== E2E WORKFLOWS ===');
for (const w of workflows) console.log(`${w.pass ? 'PASS' : 'FAIL'}  ${w.name} (${w.detail})`);
console.log(`\n=== BUTTON AUDIT: ${buttonAudit.length} tested, ${noOps.length} NO_OP ===`);
for (const b of noOps) console.log(`  NO_OP  [${b.role}] ${b.path} -> "${b.label}"`);
