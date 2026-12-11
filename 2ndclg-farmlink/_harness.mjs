// Shared Playwright harness for real-browser verification of FarmLink.
// Usage: import { launch, login, shot } from './_harness.mjs'
import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
import fs from 'node:fs';
import path from 'node:path';

export const BASE = 'http://localhost:5173';
export const API = 'http://localhost:3011';
export const SHOTS = path.resolve('_shots');

fs.mkdirSync(SHOTS, { recursive: true });

const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
];

export async function launch(opts = {}) {
  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATHS.find((p) => fs.existsSync(p)),
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const context = await browser.newContext({
    viewport: opts.viewport ?? { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];

  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e)));
  page.on('requestfailed', (r) => failedRequests.push(`${r.method()} ${r.url()} :: ${r.failure()?.errorText}`));
  page.on('response', (r) => {
    const s = r.status();
    if (s >= 400) badResponses.push(`${s} ${r.request().method()} ${r.url()}`);
  });

  page.__diag = { consoleErrors, pageErrors, failedRequests, badResponses };
  page.__browser = browser;
  page.__context = context;
  return page;
}

export function diag(page) {
  const d = page.__diag;
  return {
    consoleErrors: [...new Set(d.consoleErrors)],
    pageErrors: [...new Set(d.pageErrors)],
    failedRequests: [...new Set(d.failedRequests)],
    badResponses: [...new Set(d.badResponses)],
  };
}

export function resetDiag(page) {
  page.__diag.consoleErrors.length = 0;
  page.__diag.pageErrors.length = 0;
  page.__diag.failedRequests.length = 0;
  page.__diag.badResponses.length = 0;
}

export async function shot(page, name) {
  const f = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: f, fullPage: false });
  return f;
}

/**
 * Navigate and wait for the React tree to actually mount.
 *
 * The app is a dev-mode Vite module graph: the browser fires `load` long before
 * React has rendered (and the splash loader plus the store hydration add delay).
 * Waiting only for `domcontentloaded` therefore returns an empty #root. We wait
 * for a real paint inside #root instead, then give the page its settle window.
 */
export async function goto(page, route, { wait = 2500 } = {}) {
  // Vite's dev server compiles the module graph lazily; a cold first hit on a
  // route can take well over a minute. Wait for `domcontentloaded` (cheap) and
  // then poll for a real React paint instead of blocking on the `load` event,
  // which never settles while lazy chunks are still streaming.
  await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page
    .waitForFunction(() => (document.getElementById('root')?.innerHTML.length ?? 0) > 500, null, {
      timeout: 90000,
      polling: 250,
    })
    .catch(() => { /* page renders empty on purpose (404 etc.) — let assertions decide */ });
  await page.waitForTimeout(wait);
}
/** Log in through the real UI form and wait for the dashboard. */
export async function loginViaUI(page, email, password = 'password123', role = null) {
  await goto(page, '/login', { wait: 1200 });
  // The login page renders tabs / role chips. Fill whatever is present.
  const emailSel = 'input[type="email"], input[name="email"], input[placeholder*="mail" i], input[placeholder*="mobile" i]';
  await page.waitForSelector(emailSel, { timeout: 15000 });
  await page.fill(emailSel, email);
  const pwSel = 'input[type="password"]';
  if (await page.$(pwSel)) await page.fill(pwSel, password);
  // Try to pick a role chip if the page exposes one.
  if (role) {
    const chip = page.locator(`button:has-text("${role}")`).first();
    if (await chip.count().catch(() => 0)) await chip.click().catch(() => {});
  }
  const submit = page.locator('button[type="submit"], button:has-text("Sign In"), button:has-text("Login"), button:has-text("Log in")').first();
  await submit.click();
  await page.waitForTimeout(3500);
  return page.url();
}

/** Sets auth token in localStorage directly - faster for page sweeps. */
export async function loginViaApi(page, email, password = 'password123', role = null) {
  const resp = await page.request.post(`${API}/api/auth/login`, {
    data: { email, password, ...(role ? { role } : {}) },
  });
  const body = await resp.json();
  if (!body?.token) throw new Error(`login failed for ${email}: ${JSON.stringify(body).slice(0, 200)}`);

  // Seed the session with addInitScript instead of evaluate(). The init script
  // runs in every new document *before* any app code, so the SPA hydrates with a
  // session already in place and no evaluate() can race a pending client-side
  // navigation (which is what destroyed the execution context and crashed pages).
  await page.addInitScript((d) => {
    try {
      localStorage.setItem('kisanexus_auth', JSON.stringify(d));
      localStorage.setItem('kisanexus_token', d.token);
      if (d.user) localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
    } catch { /* storage disabled — login flow handles it */ }
  }, body);

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page
    .waitForFunction(() => (document.getElementById('root')?.innerHTML.length ?? 0) > 500, null, { timeout: 90000, polling: 250 })
    .catch(() => {});
  return body;
}

/** Writes the auth payload to localStorage, retrying if a navigation interleaves. */
async function writeAuth(page, data, attempts = 4) {
  for (let i = 0; i < attempts; i++) {
    try {
      await page.evaluate((d) => {
        localStorage.setItem('kisanexus_auth', JSON.stringify(d));
        localStorage.setItem('kisanexus_token', d.token);
        if (d.user) localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
      }, data);
      return true;
    } catch (err) {
      if (!/Execution context was destroyed|Target closed|navigat/i.test(String(err?.message))) throw err;
      await page.waitForTimeout(600);
    }
  }
  return false;
}

export async function textOf(page, sel) {
  const el = await page.$(sel);
  return el ? (await el.innerText()).trim() : null;
}

export async function pageHealth(page) {
  return page.evaluate(() => {
    const body = document.body ? document.body.innerText : '';
    return {
      bodyLen: body.length,
      hasUndefined: /\bundefined\b/.test(body),
      hasNaN: /\bNaN\b/.test(body),
      hasNull: />\s*null\s*</.test(document.body?.innerHTML ?? ''),
      h1: document.querySelector('h1')?.innerText?.trim() ?? null,
    };
  });
}

export async function close(page) {
  await page.__context?.close();
  await page.__browser?.close();
}
