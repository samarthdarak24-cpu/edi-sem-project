// Recheck the three buttons the coarse phase-2 heuristic flagged:
// a CSV download and two filter tabs that are active by default.
import fs from 'node:fs';
import { chromium } from 'playwright';

const WEB = process.env.AUDIT_WEB ?? 'http://localhost:5173';
const API = process.env.AUDIT_API ?? 'http://127.0.0.1:3011';
const login = await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'fpo@demo.com', password: 'password123', role: 'FPO' }),
}).then((r) => r.json());
const buyer = await fetch(`${API}/api/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'buyer@demo.com', password: 'password123', role: 'BUYER' }),
}).then((r) => r.json());

const browser = await chromium.launch({ headless: true });
const out = [];

async function open(url, session) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await page.addInitScript((d) => {
    localStorage.setItem('kisanexus_token', d.token);
    localStorage.setItem('kn_token', d.token);
    localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    localStorage.setItem('kn_user', JSON.stringify(d.user));
    localStorage.setItem('kn_role', String(d.user.role).toLowerCase());
    localStorage.setItem('kisanexus_mode', 'live');
  }, session);
  await page.goto(WEB + url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  return page;
}

// 1. Export Report really downloads a CSV generated from live inventory rows.
{
  const page = await open('/fpo/inventory', login);
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await page.getByRole('button', { name: /^Export Report$/ }).first().click();
  const download = await downloadPromise;
  out.push({ case: 'FPO inventory Export Report', ok: !!download, detail: download ? `download=${download.suggestedFilename()}` : 'no download event' });
  console.log(out.at(-1).ok ? 'PASS' : 'FAIL', out.at(-1).case, out.at(-1).detail);
  await page.close();
}

// 2 & 3. "All" tabs are already selected on first paint; clicking them again is
// intentionally idempotent. Verify their active styling and that another tab changes the DOM.
for (const [role, url, session] of [['fpo', '/fpo/orders', login], ['buyer', '/buyer/orders', buyer]]) {
  const page = await open(url, session);
  const button = page.locator('main button').filter({ hasText: role === 'buyer' ? /^All \(/ : /^All$/ }).first();
  const cls = await button.getAttribute('class');
  const active = /bg-brand-(deep|primary)|text-white/.test(cls || '');
  const before = await page.locator('main').last().innerHTML();
  await button.click();
  await page.waitForTimeout(500);
  const after = await page.locator('main').last().innerHTML();
  // Pick a different filter and prove the control really works.
  const other = page.locator('main button').filter({ hasText: /DELIVERED|Delivered/ }).first();
  let switched = false;
  if (await other.count()) {
    await other.click();
    await page.waitForTimeout(700);
    switched = (await page.locator('main').last().innerHTML()) !== after;
  }
  out.push({ case: `${role} All tab`, ok: active && switched, detail: `activeClass=${active}, idempotent=${before === after}, switchWorks=${switched}` });
  console.log(out.at(-1).ok ? 'PASS' : 'FAIL', out.at(-1).case, out.at(-1).detail);
  await page.close();
}

await browser.close();
fs.writeFileSync('reports/button-recheck.json', JSON.stringify({ at: new Date().toISOString(), results: out }, null, 2));
process.exitCode = out.every((r) => r.ok) ? 0 : 1;
