// Targeted browser workflows proving UI -> API -> DB -> UI for the defects fixed in this audit.
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const out = { at: new Date().toISOString(), cases: [] };
const record = (name, ok, detail) => {
  out.cases.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} :: ${detail}`);
};

async function apiLogin(role) {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${role}@demo.com`, password: 'password123', role: role.toUpperCase() }),
  });
  const j = await r.json();
  if (!r.ok || !j.token) throw new Error(`login ${role}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

const browser = await chromium.launch({ headless: true });

// 1. UI login with a signed token and guard redirect.
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await page.goto(`${WEB}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const emailInput = page.getByPlaceholder('Mobile Number or Email').first();
  const passwordInput = page.locator('input[type="password"]').first();
  await emailInput.fill('farmer@demo.com');
  await passwordInput.fill('password123');
  const before = page.url();
  await page.getByRole('button', { name: /sign in|log in|continue/i }).first().click();
  await page.waitForTimeout(3500);
  const token = await page.evaluate(() => localStorage.getItem('kisanexus_token') || localStorage.getItem('kn_token') || '');
  record('UI login issues signed token', token.startsWith('v1.'), `token=${token.slice(0, 12)} (before=${before}, after=${page.url()})`);
  const me = await fetch(`${API}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } });
  record('UI token authenticates with API', me.status === 200, `GET /api/auth/me -> ${me.status}`);
  await page.close();
}

// 2. Contact form: UI submit -> POST /api/contact -> ContactMessage row -> admin inbox.
{
  const marker = `QA contact ${Date.now()}`;
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  const posts = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/contact') && r.request().method() === 'POST') posts.push({ status: r.status(), url: r.url() });
  });
  await page.goto(`${WEB}/contact`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.locator('#contact-name').fill('QA Engineer');
  await page.locator('#contact-email').fill('qa.e2e@example.com');
  await page.locator('#contact-phone').fill('9876543210');
  await page.locator('#contact-organization').fill('KisanNexus QA');
  await page.locator('#contact-message').fill(`${marker} — verifying that the contact form persists real data.`);
  await page.getByRole('button', { name: /send message/i }).click();
  await page.waitForTimeout(2000);
  const statusText = await page.locator('[role="status"]').innerText().catch(() => '');
  record('Contact form posts to API', posts.length === 1 && posts[0].status === 201, JSON.stringify(posts));
  record('Contact form shows real success', /received/i.test(statusText), statusText.slice(0, 120));
  const emptyName = await page.locator('#contact-name').inputValue();
  record('Contact form resets after success', emptyName === '', `name="${emptyName}"`);

  const admin = await apiLogin('admin');
  const inbox = await fetch(`${API}/api/admin/contact-messages?limit=100`, { headers: { authorization: `Bearer ${admin.token}` } });
  const j = await inbox.json();
  const found = (j.data?.messages ?? []).some((m) => m.message.includes(marker));
  record('Contact message persisted and queryable', found, `admin inbox total=${j.data?.total}`);

  const adminPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await adminPage.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kn_user', JSON.stringify(d.user));
    localStorage.setItem('kn_role', 'admin');
    localStorage.setItem('kisanexus_mode', 'live');
  }, admin);
  await adminPage.goto(`${WEB}/admin/dashboard`, { waitUntil: 'domcontentloaded' });
  await adminPage.waitForTimeout(3500);
  const dashText = await adminPage.locator('main').last().innerText();
  record('Admin inbox renders persisted enquiry', dashText.includes(marker), `marker=${marker.slice(0, 24)}`);
  record('Admin governance panels render real queues', /Verification queue/.test(dashText) && /Fraud review/.test(dashText) && /Grievances/.test(dashText), 'three panels present');
  await adminPage.close();
  await page.close();
}

// 3. RBAC: non-admin cannot read admin queues.
{
  const farmer = await apiLogin('farmer');
  for (const p of ['/admin/fraud-queue', '/grievances', '/admin/contact-messages']) {
    const r = await fetch(`${API}/api${p}`, { headers: { authorization: `Bearer ${farmer.token}` } });
    record(`RBAC blocks farmer on ${p}`, r.status === 403, `HTTP ${r.status}`);
  }
}

await browser.close();
out.pass = out.cases.filter((c) => c.ok).length;
out.fail = out.cases.length - out.pass;
fs.writeFileSync('reports/qa-workflows.json', JSON.stringify(out, null, 2));
console.log(`\nRESULT ${out.pass}/${out.cases.length} workflow checks passed`);
process.exitCode = out.fail ? 1 : 0;
