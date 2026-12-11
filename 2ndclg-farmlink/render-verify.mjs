/**
 * Browser-level render verification.
 *
 * The API-contract test (e2e-verify.mjs) proves the backend returns the right
 * shapes. This proves the *UI actually renders them*: it drives a real Chrome
 * instance over the DevTools Protocol, signs in, loads each dashboard, and
 * asserts that values which only exist in the database appear in the DOM.
 *
 * Uses Node 22's built-in WebSocket — no puppeteer/playwright needed.
 */

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_ORIGIN || 'http://localhost:5173';
const API = process.env.API_ORIGIN || 'http://localhost:3011/api';
const PORT = Number(process.env.CDP_PORT || 9333);

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

// Markers that exist ONLY in the SQLite database (not in the seeded demo store).
const DB_MARKERS = {
  crops: ['Wheat', 'Pomegranate', 'Soybean'],
  orderNumberPrefix: 'KNX-',
  location: 'Nashik',
};

function findChrome() {
  for (const c of CHROME_CANDIDATES) if (existsSync(c)) return c;
  throw new Error('No Chrome/Edge binary found');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Minimal CDP client over the built-in WebSocket. */
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.closed = false;
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    });
    // Without this a dropped socket just hangs every in-flight request until its
    // timeout, which surfaces as an opaque "CDP timeout" instead of the cause.
    const fail = (reason) => {
      this.closed = true;
      for (const { reject } of this.pending.values()) reject(new Error(reason));
      this.pending.clear();
    };
    ws.addEventListener('close', () => fail('CDP connection closed'), { once: true });
    ws.addEventListener('error', () => fail('CDP connection error'), { once: true });
  }

  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new CDP(ws);
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (this.closed) return Promise.reject(new Error(`CDP connection closed (${method})`));
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        this.pending.delete(id);
        reject(e);
        return;
      }
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, timeoutMs);
    });
  }

  /**
   * Evaluate an expression in the page and return its JSON value.
   * A freshly-navigated headless renderer can be briefly unresponsive, so
   * transient timeouts are retried rather than failing the whole run.
   */
  async eval(expression, attempts = 3) {
    let lastErr;
    for (let i = 0; i < attempts; i += 1) {
      try {
        const r = await this.send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true,
        }, 15000);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval failed');
        return r.result?.value;
      } catch (e) {
        lastErr = e;
        if (/connection closed/i.test(e.message || '')) throw e;
        await new Promise((res) => setTimeout(res, 600));
      }
    }
    throw lastErr;
  }

  close() { try { this.ws.close(); } catch {} }
}

async function loginToken(email, role) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'demo123', role }),
  });
  const j = await res.json();
  return { token: j.token, user: j.user, farmerId: j.farmerId, buyerId: j.buyerId };
}

async function main() {
  const chrome = findChrome();
  const profile = mkdtempSync(join(tmpdir(), 'farmlink-cdp-'));

  const proc = spawn(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-first-run',
    '--disable-extensions',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: 'ignore' });

  const results = [];
  const check = (label, pass, detail = '') => results.push({ label, pass: !!pass, detail });

  try {
    // Wait for the debugger endpoint.
    let targets = null;
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      try {
        const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        targets = await r.json();
        if (targets?.length) break;
      } catch { /* not up yet */ }
    }
    if (!targets?.length) throw new Error('Chrome debugger never came up');

    const page = targets.find((t) => t.type === 'page') ?? targets[0];
    const cdp = await CDP.connect(page.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    // Load the app origin first so localStorage is same-origin.
    await cdp.send('Page.navigate', { url: `${APP}/login` });
    await sleep(3500);

    /**
     * A SPA navigation tears down and recreates the execution context, and an
     * evaluate issued during that swap can hang indefinitely. Poll with a short
     * timeout until the new context actually answers before evaluating into it.
     */
    const waitForResponsive = async () => {
      for (let i = 0; i < 30; i++) {
        try {
          await cdp.send('Runtime.evaluate', { expression: '1', returnByValue: true }, 2000);
          return true;
        } catch { await sleep(400); }
      }
      return false;
    };

    if (!(await waitForResponsive())) throw new Error('Renderer never became responsive');

    const scenarios = [
      { role: 'FARMER', email: 'farmer@demo.com', path: '/farmer/dashboard', label: 'Farmer dashboard', catalogue: '/farmer/produce', orders: '/farmer/orders' },
      { role: 'FPO', email: 'fpo@demo.com', path: '/fpo/dashboard', label: 'FPO dashboard', catalogue: '/fpo/produce', orders: '/fpo/orders' },
      { role: 'BUYER', email: 'buyer@demo.com', path: '/buyer/dashboard', label: 'Buyer dashboard', catalogue: '/buyer/marketplace', orders: '/buyer/orders' },
    ];

    for (const sc of scenarios) {
      const { token, user } = await loginToken(sc.email, sc.role);

      // Seed the session exactly as the login page would. Note the app reads
      // BOTH key families — kisanexus_* (primary) and kn_* (legacy) — so both
      // have to be populated or the dashboards boot with no current user.
      await cdp.eval(`
        (() => {
          localStorage.setItem('kisanexus_token', ${JSON.stringify(token)});
          localStorage.setItem('kn_token', ${JSON.stringify(token)});
          localStorage.setItem('kisanexus_user', ${JSON.stringify(JSON.stringify(user))});
          localStorage.setItem('kn_user', ${JSON.stringify(JSON.stringify(user))});
          localStorage.setItem('kn_role', ${JSON.stringify(sc.role.toLowerCase())});
          localStorage.setItem('kisanexus_mode', 'live');
          return true;
        })()
      `);

      await cdp.send('Page.navigate', { url: `${APP}${sc.path}` });
      // Give the loader, the store hydration and the backend sync time to settle.
      await sleep(9000);
      await waitForResponsive();

      const text = await cdp.eval('document.body ? document.body.innerText : ""');
      const html = await cdp.eval('document.body ? document.body.innerHTML.length : 0');

      const body = String(text || '');
      const lower = body.toLowerCase();

      check(`${sc.label}: rendered content`, body.length > 200, `${body.length} chars of text`);
      check(`${sc.label}: no blank root`, html > 5000, `${html} chars of HTML`);

      // The analytics dashboards render aggregates (totals, charts), so the
      // itemised SQLite rows are asserted on the pages that actually list them:
      // the catalogue for crop names, the orders page for backend order refs.
      const goto = async (path, ms = 7000) => {
        await cdp.send('Page.navigate', { url: `${APP}${path}` });
        await sleep(ms);
        await waitForResponsive();
        return String(await cdp.eval('document.body ? document.body.innerText : ""'));
      };

      const catalogueBody = await goto(sc.catalogue);
      const cropHits = DB_MARKERS.crops.filter((c) => catalogueBody.includes(c));
      check(
        `${sc.label}: catalogue shows DB crop data`,
        cropHits.length > 0,
        cropHits.length ? `found: ${cropHits.join(', ')}` : 'no DB crops in DOM'
      );

      // The order number prefix is generated by the backend orderNumber column.
      const ordersBody = await goto(sc.orders);
      const hasRef = ordersBody.includes(DB_MARKERS.orderNumberPrefix);
      check(
        `${sc.label}: orders page shows backend refs`,
        hasRef,
        hasRef ? `found ${DB_MARKERS.orderNumberPrefix}` : 'no KNX- order ref'
      );

      // No unhandled error boundary text.
      const errish = /something went wrong|application error|cannot read propert|is not a function/i.test(lower);
      check(`${sc.label}: no runtime error text`, !errish, errish ? 'error text present' : 'clean');

      // Navigation chrome rendered (proves the dashboard layout mounted).
      const navish = /dashboard|marketplace|orders/i.test(lower);
      check(`${sc.label}: dashboard shell mounted`, navish);

      results.push({ label: `${sc.label}: sample`, pass: true, detail: body.replace(/\s+/g, ' ').slice(0, 150) + '…' });
    }

    cdp.close();
  } finally {
    // Chrome spawns a tree of renderer/GPU children, so killing the launcher
    // alone leaves processes holding the debug port — which makes the NEXT run
    // connect to a stale target and hang. Kill the whole tree.
    try {
      if (process.platform === 'win32' && proc.pid) {
        spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        proc.kill();
      }
    } catch { try { proc.kill(); } catch {} }
    await sleep(600);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }

  console.log('\n============== BROWSER RENDER VERIFICATION ==============');
  for (const r of results) {
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.label}${r.detail ? `\n        ${r.detail}` : ''}`);
  }
  const fails = results.filter((r) => !r.pass);
  console.log(`\nTOTAL: ${results.length - fails.length} passed, ${fails.length} failed`);
  if (fails.length) process.exitCode = 1;
}

main().catch((e) => { console.error('FATAL:', e.message); process.exitCode = 1; });
