// Recheck the buyer detail routes with IDs fetched from the live API (the first
// independent sweep used placeholder IDs and therefore got expected 404s).
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const login = await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'buyer@demo.com', password: 'password123', role: 'BUYER' }),
}).then((r) => r.json());

async function firstId(path) {
  const r = await fetch(`${API}/api${path}`, { headers: { authorization: `Bearer ${login.token}` } });
  const j = await r.json();
  const list = Array.isArray(j.data) ? j.data : (j.data?.orders ?? j.data?.requirements ?? []);
  return list[0]?.id;
}

const targets = [
  `/buyer/orders/${await firstId('/buyer/orders')}`,
  `/buyer/requirements/${await firstId('/buyer/requirements')}`,
];
const browser = await chromium.launch({ headless: true });
const results = [];
for (const target of targets) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kn_user', JSON.stringify(d.user));
    localStorage.setItem('kn_role', 'buyer');
    localStorage.setItem('kisanexus_mode', 'live');
  }, login);
  const errors = { console: [], http: [] };
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(m.text().slice(0, 300)); });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/')) errors.http.push(`${r.status()} ${r.url()}`); });
  await page.goto(WEB + target, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  const text = await page.locator('main').last().innerText();
  results.push({ url: target, status: errors.console.length || errors.http.length ? 'FLAGGED' : 'PASS', textLen: text.length, errors });
  console.log(results.at(-1).status, target, `len=${text.length}`, errors.http.join(' | '));
  await page.close();
}
await browser.close();
fs.writeFileSync('reports/detail-recheck.json', JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
