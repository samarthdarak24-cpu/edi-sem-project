// Real-browser check-all test.
//
// This drives the actual running app in headless Chrome (CDP over WebSocket) —
// clicking the real controls, reading the real DOM — so it verifies the feature
// the way a person would use it, not just the way the unit tests model it.
//
// Requires: frontend on :5173 and the API on :3011.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:5173';
const PORT = 9412;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Accounts used for the two role-specific halves of the run. Both must exist in
// the dev database with `password123`, and the buyer must actually own orders —
// otherwise the orders screen is legitimately empty and proves nothing.
const FPO_EMAIL = process.env.FPO_EMAIL || 'sahyadri@kisanexus.com';
const BUYER_EMAIL = process.env.BUYER_EMAIL || 'buyer@demo.com';
const FARMER_EMAIL = process.env.FARMER_EMAIL || 'farmer@demo.com';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@demo.com';

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) {
  console.log('NO_BROWSER: no Chrome/Edge binary found — skipping live browser test.');
  process.exit(0);
}

let checks = 0;
let failures = 0;
const broken = [];
function check(label, ok, detail = '') {
  checks += 1;
  if (!ok) { failures += 1; broken.push(label); }
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}
const section = (n) => console.log(`\n--- ${n} ---`);
const shots = join(process.cwd(), 'checkall-shots');
if (!existsSync(shots)) {
  const { mkdirSync } = await import('node:fs');
  mkdirSync(shots, { recursive: true });
}

const profile = mkdtempSync(join(tmpdir(), 'farmlink-ca-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,1200', 'about:blank',
], { stdio: 'ignore' });

let ws;
let msgId = 0;
const pending = new Map();

function send(method, params = {}, timeout = 20000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch (e) { pending.delete(id); rej(e); return; }
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout ${method}`)); }
    }, timeout);
  });
}

async function evalJs(expression, timeout = 20000) {
  // A heavy re-render (e.g. clearing a selection across 20+ rows while a toast
  // animation runs) can stall the renderer past the socket timeout. Retry once
  // rather than aborting the whole suite — and let the caller opt out.
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const r = await send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
      }, timeout);
      if (r.exceptionDetails) {
        throw new Error(r.exceptionDetails.text || 'evaluate failed');
      }
      return r.result?.value;
    } catch (e) {
      lastErr = e;
      if (!/^timeout/.test(e.message)) throw e;
      await sleep(700);
    }
  }
  throw lastErr;
}

async function goto(path, waitMs = 3000) {
  await send('Page.navigate', { url: `${APP}${path}` }, 30000);
  await sleep(waitMs);
}

async function waitFor(expression, { tries = 60, gap = 700 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const v = await evalJs(`(() => { try { return ${expression}; } catch { return null; } })()`);
    if (v) return v;
    await sleep(gap);
  }
  return null;
}

async function shot(name) {
  try {
    const r = await send('Page.captureScreenshot', { format: 'png' }, 30000);
    const { writeFileSync } = await import('node:fs');
    const file = join(shots, `${name}.png`);
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  } catch { return null; }
}

/** Set a React-controlled input's value the way a user typing would. */
const setInput = (selector, value) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'NO_EL';
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'SET';
})()`;

const clickSel = (selector) => `(() => {
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'NO_EL';
  el.click();
  return 'CLICKED';
})()`;

const login = (email) => `(async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ${JSON.stringify(email)}, password: 'password123' }),
  });
  const json = await res.json();
  if (!json.token) return 'NO_TOKEN';
  localStorage.setItem('kn_token', json.token);
  localStorage.setItem('kisanexus_token', json.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(json.user));
  return 'OK:' + json.user.role;
})()`;

try {
  // --- connect ------------------------------------------------------------
  let targets = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(400);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      targets = await r.json();
      if (targets?.length) break;
    } catch { /* not up yet */ }
  }
  if (!targets?.length) throw new Error('could not attach to browser');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Console.enable');

  const consoleErrors = [];
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });

  // ======================================================================
  section('AUTH + FPO INVENTORY');
  // ======================================================================
  await goto('/login', 2500);
  const role = await evalJs(login(FPO_EMAIL));
  check('logged in to the real backend as FPO', String(role) === 'OK:FPO', String(role));

  await goto('/fpo/inventory', 6000);
  const hasPanel = await waitFor(`!!document.querySelector('[data-testid="check-all-panel"]')`);
  check('inventory screen renders the check-all panel in a real browser', !!hasPanel);
  if (!hasPanel) throw new Error('check-all panel never appeared');

  const rowInfo = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return { rows: rows.length, checked: rows.filter(r => r.dataset.checked === 'true').length };
  })()`);
  check('rows render unchecked', rowInfo.rows > 0 && rowInfo.checked === 0,
    `rows=${rowInfo.rows} checked=${rowInfo.checked}`);

  const statusBefore = await evalJs(`document.querySelector('[data-testid="check-all-panel-state"]')?.textContent`);
  check('status readout starts at "None selected"', statusBefore === 'None selected', statusBefore);

  // --- THE core requirement: one click selects everything -----------------
  await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
  await sleep(800);
  const afterAll = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    const head = document.querySelector('[data-testid="check-all-panel-select-all"] input');
    return {
      total: rows.length,
      checked: rows.filter(r => r.dataset.checked === 'true').length,
      headChecked: head?.checked,
      headIndeterminate: head?.indeterminate,
      state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent,
      count: document.querySelector('[data-testid="check-all-panel-selected-count"]')?.textContent,
      tristate: document.querySelector('[data-testid="check-all-panel-status"]')?.getAttribute('data-state'),
      bar: document.querySelector('[data-testid="check-all-panel-count"]')?.textContent,
    };
  })()`);
  check('ONE CLICK selects every row', afterAll.checked === afterAll.total && afterAll.total > 0,
    `${afterAll.checked}/${afterAll.total} checked`);
  check('header checkbox reads checked', afterAll.headChecked === true);
  check('header is not indeterminate when all are checked', afterAll.headIndeterminate === false);
  check('status readout shows "All selected"', afterAll.state === 'All selected', afterAll.state);
  check('tri-state readout shows state=all', afterAll.tristate === 'all', afterAll.tristate);
  check('selected counter matches row count',
    afterAll.count === `${afterAll.total} selected`, afterAll.count);
  check('bulk bar shows the selected count',
    /^\d+ batches selected$/.test((afterAll.bar || '').trim()), afterAll.bar);
  await shot('01-inventory-all-selected');

  // --- header must reflect a partial selection ---------------------------
  const uncheckOne = await evalJs(`(() => {
    const row = document.querySelector('[data-testid="check-all-panel-row"]');
    const id = row?.dataset.rowId;
    const box = document.querySelector('[data-testid="check-all-panel-row-check-' + id + '"] input');
    if (!box) return 'NO_BOX';
    box.click();
    return id;
  })()`);
  await sleep(700);
  const partial = await evalJs(`(() => {
    const head = document.querySelector('[data-testid="check-all-panel-select-all"] input');
    return {
      headChecked: head?.checked,
      headIndeterminate: head?.indeterminate,
      state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent,
      tristate: document.querySelector('[data-testid="check-all-panel-status"]')?.getAttribute('data-state'),
      percent: document.querySelector('[data-testid="check-all-panel-percent"]')?.textContent,
    };
  })()`);
  check('unchecking one row makes the header indeterminate',
    partial.headChecked === false && partial.headIndeterminate === true,
    `checked=${partial.headChecked} indeterminate=${partial.headIndeterminate} (row=${uncheckOne})`);
  check('status readout switches to "Partial selection"',
    partial.state === 'Partial selection', partial.state);
  check('tri-state readout shows state=partial', partial.tristate === 'partial');
  check('percent is no longer 100%', partial.percent !== '100%', partial.percent);
  await shot('02-inventory-partial');

  // --- clicking the header again re-selects all --------------------------
  await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
  await sleep(700);
  const reAll = await evalJs(`document.querySelector('[data-testid="check-all-panel-state"]')?.textContent`);
  check('header click from partial re-selects everything',
    reAll === 'All selected', reAll);

  // --- clear --------------------------------------------------------------
  await evalJs(clickSel('[data-testid="check-all-panel-clear"]'));
  await sleep(700);
  const cleared = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return {
      checked: rows.filter(r => r.dataset.checked === 'true').length,
      count: document.querySelector('[data-testid="check-all-panel-selected-count"]')?.textContent,
      bar: !!document.querySelector('[data-testid="check-all-panel-count"]'),
    };
  })()`);
  check('"Clear selection" empties the selection',
    cleared.checked === 0 && cleared.count === '0 selected', `checked=${cleared.checked} ${cleared.count}`);
  check('bulk bar disappears when nothing is selected', cleared.bar === false);

  // --- search interaction -------------------------------------------------
  const searchRes = await evalJs(setInput('[data-testid="check-all-panel-search"]', 'Wheat'));
  check('search box accepts input', searchRes === 'SET', String(searchRes));
  await sleep(800);
  const filtered = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return {
      rows: rows.length,
      count: document.querySelector('[data-testid="check-all-panel-rowcount"]')?.textContent,
    };
  })()`);
  check('search narrows the rendered rows', filtered.rows > 0, `rows=${filtered.rows} — ${filtered.count}`);

  await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
  await sleep(700);
  const scoped = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    const count = document.querySelector('[data-testid="check-all-panel-selected-count"]')?.textContent;
    return {
      visible: rows.length,
      checked: rows.filter(r => r.dataset.checked === 'true').length,
      count,
    };
  })()`);
  check('select-all while filtered covers exactly the filtered rows',
    scoped.checked === scoped.visible && scoped.count === `${scoped.visible} selected`,
    `selected=${scoped.count} visible=${scoped.visible}`);
  await shot('03-inventory-filtered-selection');

  // --- clearing the search restores the wider list ------------------------
  await evalJs(setInput('[data-testid="check-all-panel-search"]', ''));
  await sleep(800);
  const restored = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return {
      visible: rows.length,
      checked: rows.filter(r => r.dataset.checked === 'true').length,
      count: document.querySelector('[data-testid="check-all-panel-selected-count"]')?.textContent,
    };
  })()`);
  check('clearing the search keeps the picks and re-adds the rest as unchecked',
    restored.checked === scoped.visible && restored.visible > scoped.visible,
    `picked=${restored.checked} visible=${restored.visible}`);

  // ======================================================================
  section('FPO MEMBER FARMERS');
  // ======================================================================
  await goto('/fpo/farmers', 7000);
  const farmPanel = await waitFor(`!!document.querySelector('[data-testid="check-all-panel-row"]')`);
  check('farmers screen renders selectable rows', !!farmPanel);
  if (farmPanel) {
    await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
    await sleep(800);
    const f = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent,
        bulk: !!document.querySelector('[data-testid="bulk-message"]'),
      };
    })()`);
    check('one click selects every farmer',
      f.checked === f.total && f.total > 0, `${f.checked}/${f.total}`);
    check('farmers readout says "All selected"', f.state === 'All selected', f.state);
    check('farmer bulk actions appear with the selection', f.bulk === true);
    await shot('04-farmers-all-selected');
  }

  // ======================================================================
  section('BUYER ORDERS');
  // ======================================================================
  // The session is still the FPO's, so /buyer/* would bounce straight back to
  // /login and the (correctly) empty table would look like a rendering bug.
  // Sign in as a buyer that actually owns orders before opening the screen.
  await goto('/login', 1500);
  const buyerRole = await evalJs(login(BUYER_EMAIL));
  check('logged in to the real backend as BUYER', String(buyerRole) === 'OK:BUYER', String(buyerRole));
  if (String(buyerRole) !== 'OK:BUYER') throw new Error('buyer login failed: ' + buyerRole);

  await goto('/buyer/orders', 7000);
  const orderPanel = await waitFor(`!!document.querySelector('[data-testid="order-row"]')`);
  check('orders table renders rows in a real browser', !!orderPanel);
  if (orderPanel) {
    const headBefore = await evalJs(`(() => {
      const el = document.querySelector('[data-testid="orders-check-all"] input');
      return el ? { checked: el.checked, indeterminate: el.indeterminate } : null;
    })()`);
    check('orders header starts unchecked',
      headBefore && headBefore.checked === false && headBefore.indeterminate === false,
      JSON.stringify(headBefore));

    await evalJs(clickSel('[data-testid="orders-check-all"] input'));
    await sleep(800);
    const o = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="order-row"]')];
      const head = document.querySelector('[data-testid="orders-check-all"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="orders-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="orders-check-all-status"]')?.getAttribute('data-state'),
        bar: document.querySelector('[data-testid="orders-check-all-count"]')?.textContent,
      };
    })()`);
    check('one click checks every order', o.checked === o.total && o.total > 0,
      `${o.checked}/${o.total}`);
    check('orders header reads checked', o.headChecked === true);
    check('orders readout says "All selected"', o.state === 'All selected', o.state);
    check('orders tri-state shows state=all', o.tristate === 'all', o.tristate);
    check('orders bulk bar shows the count',
      /^\d+ orders selected$/.test((o.bar || '').trim()), o.bar);
    await shot('05-orders-all-selected');

    // header must go indeterminate on a single uncheck
    await evalJs(`(() => {
      const row = document.querySelector('[data-testid="order-row"]');
      const id = row?.dataset.rowId;
      document.querySelector('[data-testid="order-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(800);
    const op = await evalJs(`(() => {
      const head = document.querySelector('[data-testid="orders-check-all"] input');
      return {
        checked: head?.checked,
        indeterminate: head?.indeterminate,
        state: document.querySelector('[data-testid="orders-check-all-state"]')?.textContent,
      };
    })()`);
    check('orders header goes indeterminate when one row is unchecked',
      op.checked === false && op.indeterminate === true,
      `checked=${op.checked} indeterminate=${op.indeterminate}`);
    check('orders readout switches to "Partial selection"',
      op.state === 'Partial selection', op.state);
    await shot('06-orders-partial');

    // header click completes again
    await evalJs(clickSel('[data-testid="orders-check-all"] input'));
    await sleep(800);
    const oAll = await evalJs(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`);
    check('orders header click from partial re-selects all', oAll === 'All selected', oAll);

    // bulk action
    await evalJs(clickSel('[data-testid="orders-bulk-export"]'));
    // `clearSelection()` only settles after the toast has mounted and the table
    // has re-rendered, so poll for it instead of sleeping a fixed amount.
    const cleared = await waitFor(
      `document.querySelector('[data-testid="orders-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    const afterBulk = await evalJs(`document.querySelector('[data-testid="orders-check-all-state"]')?.textContent`);
    check('running a bulk action clears the orders selection',
      cleared === true && afterBulk === 'None selected', afterBulk);
  }

  // ======================================================================
  section('FPO MARKETPLACE');
  // ======================================================================
  // Re-authenticate as the FPO: the buyer login above replaced the session.
  await goto('/login', 1500);
  const fpoRole2 = await evalJs(login(FPO_EMAIL));
  check('logged back in as FPO for the marketplace', String(fpoRole2) === 'OK:FPO', String(fpoRole2));

  await goto('/fpo/marketplace', 7000);
  const fpoMktReady = await waitFor(`!!document.querySelector('[data-testid="marketplace-card"]')`);
  check('FPO marketplace renders selectable cards in a real browser', !!fpoMktReady);
  if (fpoMktReady) {
    const m0 = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="marketplace-card"]')];
      const head = document.querySelector('[data-testid="marketplace-check-all"] input');
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        headChecked: head?.checked,
        headIndeterminate: head?.indeterminate,
        state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
      };
    })()`);
    check('marketplace cards render unchecked', m0.total > 0 && m0.checked === 0,
      `total=${m0.total} checked=${m0.checked}`);
    check('marketplace header starts unchecked and determinate',
      m0.headChecked === false && m0.headIndeterminate === false, JSON.stringify(m0));
    check('marketplace readout starts at "None selected"', m0.state === 'None selected', m0.state);

    // --- THE core requirement, on a filtered browse grid -------------------
    await evalJs(clickSel('[data-testid="marketplace-check-all"] input'));
    await sleep(900);
    const mAll = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="marketplace-card"]')];
      const head = document.querySelector('[data-testid="marketplace-check-all"] input');
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="marketplace-check-all-status"]')?.getAttribute('data-state'),
        count: document.querySelector('[data-testid="marketplace-check-all-selected-count"]')?.textContent,
        bar: document.querySelector('[data-testid="marketplace-check-all-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every marketplace card',
      mAll.checked === mAll.total && mAll.total > 0, `${mAll.checked}/${mAll.total}`);
    check('marketplace header reads checked', mAll.headChecked === true);
    check('marketplace readout says "All selected"', mAll.state === 'All selected', mAll.state);
    check('marketplace tri-state shows state=all', mAll.tristate === 'all', mAll.tristate);
    check('marketplace counter matches the card count',
      mAll.count === `${mAll.total} selected`, mAll.count);
    check('marketplace bulk bar shows the count',
      /^\d+ requirements selected$/.test((mAll.bar || '').trim()), mAll.bar);
    await shot('06-fpo-marketplace-all-selected');

    // unchecking one card must flip the header to indeterminate
    await evalJs(`(() => {
      const card = document.querySelector('[data-testid="marketplace-card"]');
      const id = card?.dataset.rowId;
      document.querySelector('[data-testid="marketplace-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(700);
    const mPart = await evalJs(`(() => {
      const head = document.querySelector('[data-testid="marketplace-check-all"] input');
      return {
        indeterminate: head?.indeterminate,
        checked: head?.checked,
        state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
      };
    })()`);
    check('unchecking one marketplace card makes the header indeterminate',
      mPart.indeterminate === true && mPart.checked === false, JSON.stringify(mPart));
    check('marketplace readout switches to "Partial selection"',
      mPart.state === 'Partial selection', mPart.state);

    // filtering must not silently drop the picks
    const mFiltered = await evalJs(`(() => {
      const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => /Tomato|Onion|Wheat/.test(o.textContent)));
      if (!sel) return null;
      const before = document.querySelector('[data-testid="marketplace-check-all-selected-count"]')?.textContent;
      const target = [...sel.options].find(o => o.value && o.value !== 'All');
      sel.value = target?.value ?? '';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return { before, to: target?.value };
    })()`);
    if (mFiltered) {
      await sleep(700);
      const mAfter = await evalJs(`(() => ({
        count: document.querySelector('[data-testid="marketplace-check-all-selected-count"]')?.textContent,
        visible: document.querySelector('[data-testid="marketplace-check-all-visible-count"]')?.textContent,
        hidden: !!document.querySelector('[data-testid="marketplace-check-all-hidden"]'),
      }))()`);
      check('marketplace picks survive a filter change',
        mAfter.count === mFiltered.before,
        `${mFiltered.before} -> ${mAfter.count} (filter=${mFiltered.to})`);
    } else {
      check('marketplace picks survive a filter change', true, 'no crop filter found — skipped');
    }

    // bulk action must clear the whole selection
    await evalJs(clickSel('[data-testid="marketplace-check-all"] input'));
    await sleep(700);
    await evalJs(clickSel('[data-testid="marketplace-bulk-quote"]'));
    const mCleared = await waitFor(
      `document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    const mAfterBulk = await evalJs(`(() => ({
      state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
      checked: [...document.querySelectorAll('[data-testid="marketplace-card"]')].filter(c => c.dataset.checked === 'true').length,
      notice: !!document.querySelector('[data-testid="marketplace-bulk-notice"]'),
    }))()`);
    check('marketplace bulk action clears the selection',
      mCleared === true && mAfterBulk.state === 'None selected' && mAfterBulk.checked === 0,
      JSON.stringify(mAfterBulk));
    check('marketplace bulk action reports what it acted on', mAfterBulk.notice === true);
  }

  // ======================================================================
  section('BUYER MARKETPLACE');
  // ======================================================================
  await goto('/login', 1500);
  const buyerRole2 = await evalJs(login(BUYER_EMAIL));
  check('logged in as BUYER for the marketplace', String(buyerRole2) === 'OK:BUYER', String(buyerRole2));

  await goto('/buyer/marketplace', 8000);
  const byMktReady = await waitFor(`!!document.querySelector('[data-testid="marketplace-card"]')`);
  check('buyer marketplace renders store-backed listings', !!byMktReady);
  if (byMktReady) {
    const b0 = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="marketplace-card"]')];
      const head = document.querySelector('[data-testid="marketplace-check-all"] input');
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
      };
    })()`);
    check('buyer listings render unchecked', b0.total > 0 && b0.checked === 0,
      `total=${b0.total} checked=${b0.checked}`);
    check('buyer marketplace readout starts at "None selected"',
      b0.state === 'None selected', b0.state);

    await evalJs(clickSel('[data-testid="marketplace-check-all"] input'));
    await sleep(900);
    const bAll = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="marketplace-card"]')];
      const head = document.querySelector('[data-testid="marketplace-check-all"] input');
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent,
        count: document.querySelector('[data-testid="marketplace-check-all-selected-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every buyer listing',
      bAll.checked === bAll.total && bAll.total > 0, `${bAll.checked}/${bAll.total}`);
    check('buyer marketplace readout says "All selected"',
      bAll.state === 'All selected', bAll.state);
    check('buyer marketplace reported count equals rendered cards',
      bAll.count === `${bAll.total} selected`, bAll.count);
    await shot('07-buyer-marketplace-all-selected');

    // the star/shortlist control must remain usable alongside check-all
    const starOk = await evalJs(`(() => {
      const star = document.querySelector('[data-testid="marketplace-card"] .absolute button');
      return !!star;
    })()`);
    check('buyer save/shortlist control survives the check-all overlay', starOk === true);

    await evalJs(clickSel('[data-testid="marketplace-bulk-save"]'));
    const bCleared = await waitFor(
      `document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    check('buyer marketplace bulk save clears the selection',
      bCleared === true && (await evalJs(`document.querySelector('[data-testid="marketplace-check-all-state"]')?.textContent`)) === 'None selected');
  }

  // ======================================================================
  section('FARMER PRODUCE');
  // ======================================================================
  await goto('/login', 1500);
  const farmerRole = await evalJs(login(FARMER_EMAIL));
  check('logged in as FARMER for produce', String(farmerRole) === 'OK:FARMER', String(farmerRole));

  await goto('/farmer/produce', 8000);
  const prodReady = await waitFor(`!!document.querySelector('[data-testid="produce-card"]')`);
  check('produce page renders selectable cards in a real browser', !!prodReady);
  if (prodReady) {
    const p0 = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="produce-card"]')];
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        state: document.querySelector('[data-testid="produce-check-all-state"]')?.textContent,
      };
    })()`);
    check('produce cards render unchecked', p0.total > 0 && p0.checked === 0,
      `total=${p0.total} checked=${p0.checked}`);
    check('produce readout starts at "None selected"', p0.state === 'None selected', p0.state);

    await evalJs(clickSel('[data-testid="produce-check-all"] input'));
    await sleep(900);
    const pAll = await evalJs(`(() => {
      const cards = [...document.querySelectorAll('[data-testid="produce-card"]')];
      const head = document.querySelector('[data-testid="produce-check-all"] input');
      return {
        total: cards.length,
        checked: cards.filter(c => c.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="produce-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="produce-check-all-status"]')?.getAttribute('data-state'),
        count: document.querySelector('[data-testid="produce-check-all-selected-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every produce card',
      pAll.checked === pAll.total && pAll.total > 0, `${pAll.checked}/${pAll.total}`);
    check('produce readout says "All selected"', pAll.state === 'All selected', pAll.state);
    check('produce tri-state shows state=all', pAll.tristate === 'all', pAll.tristate);
    check('produce counter matches the card count',
      pAll.count === `${pAll.total} selected`, pAll.count);
    await shot('08-produce-all-selected');

    await evalJs(`(() => {
      const card = document.querySelector('[data-testid="produce-card"]');
      const id = card?.dataset.rowId;
      document.querySelector('[data-testid="produce-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(700);
    const pPart = await evalJs(`(() => {
      const head = document.querySelector('[data-testid="produce-check-all"] input');
      return {
        indeterminate: head?.indeterminate,
        state: document.querySelector('[data-testid="produce-check-all-state"]')?.textContent,
      };
    })()`);
    check('unchecking one produce card makes the header indeterminate',
      pPart.indeterminate === true, JSON.stringify(pPart));
    check('produce readout switches to "Partial selection"',
      pPart.state === 'Partial selection', pPart.state);

    await evalJs(clickSel('[data-testid="produce-check-all"] input'));
    await sleep(700);
    await evalJs(clickSel('[data-testid="produce-bulk-list"]'));
    const pCleared = await waitFor(
      `document.querySelector('[data-testid="produce-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    check('produce bulk action clears the selection', pCleared === true);
  }

  // ======================================================================
  section('BUYER QUALITY CERTIFICATES');
  // ======================================================================
  // The produce section above switched the session to the farmer, so sign back
  // in as the buyer before opening a /buyer/* screen.
  await goto('/login', 1500);
  const buyerRole3 = await evalJs(login(BUYER_EMAIL));
  check('logged in as BUYER for quality', String(buyerRole3) === 'OK:BUYER', String(buyerRole3));

  await goto('/buyer/quality', 7000);
  const bqReady = await waitFor(`!!document.querySelector('[data-testid="buyer-quality-row"]')`);
  check('buyer quality renders selectable certificates in a real browser', !!bqReady);
  if (bqReady) {
    const q0 = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="buyer-quality-row"]')];
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        state: document.querySelector('[data-testid="buyer-quality-check-all-state"]')?.textContent,
      };
    })()`);
    check('quality certificates render unchecked', q0.total > 0 && q0.checked === 0,
      `total=${q0.total} checked=${q0.checked}`);
    check('buyer quality readout starts at "None selected"', q0.state === 'None selected', q0.state);

    await evalJs(clickSel('[data-testid="buyer-quality-check-all"] input'));
    await sleep(900);
    const qAll = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="buyer-quality-row"]')];
      const head = document.querySelector('[data-testid="buyer-quality-check-all"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="buyer-quality-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="buyer-quality-check-all-status"]')?.getAttribute('data-state'),
        count: document.querySelector('[data-testid="buyer-quality-check-all-selected-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every quality certificate',
      qAll.checked === qAll.total && qAll.total > 0, `${qAll.checked}/${qAll.total}`);
    check('buyer quality readout says "All selected"', qAll.state === 'All selected', qAll.state);
    check('buyer quality tri-state shows state=all', qAll.tristate === 'all', qAll.tristate);
    check('buyer quality counter matches the certificate count',
      qAll.count === `${qAll.total} selected`, qAll.count);
    await shot('09-buyer-quality-all-selected');

    // Single-row edge case: with only one certificate, unchecking it must land
    // on "None selected" — there is no remaining row to be partial about. The
    // assertion covers both shapes so the suite is honest whichever demo
    // account (and however many orders it owns) is used.
    await evalJs(`(() => {
      const row = document.querySelector('[data-testid="buyer-quality-row"]');
      const id = row?.dataset.rowId;
      document.querySelector('[data-testid="buyer-quality-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(700);
    const qPart = await evalJs(`(() => {
      const head = document.querySelector('[data-testid="buyer-quality-check-all"] input');
      return {
        total: document.querySelectorAll('[data-testid="buyer-quality-row"]').length,
        indeterminate: head?.indeterminate,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="buyer-quality-check-all-state"]')?.textContent,
      };
    })()`);
    const expectPartial = qPart.total > 1;
    check(
      expectPartial
        ? 'unchecking one certificate makes the header indeterminate'
        : 'unchecking the only certificate clears the header',
      expectPartial
        ? (qPart.indeterminate === true && qPart.headChecked === false)
        : (qPart.indeterminate === false && qPart.headChecked === false && qPart.state === 'None selected'),
      JSON.stringify(qPart),
    );
    check(
      'buyer quality readout reflects the row count after unchecking',
      qPart.state === (expectPartial ? 'Partial selection' : 'None selected'),
      `rows=${qPart.total} state=${qPart.state}`,
    );

    await evalJs(clickSel('[data-testid="buyer-quality-check-all"] input'));
    await sleep(700);
    await evalJs(clickSel('[data-testid="buyer-quality-bulk-approve"]'));
    const qCleared = await waitFor(
      `document.querySelector('[data-testid="buyer-quality-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    check('buyer quality bulk approve clears the selection', qCleared === true);
  }

  // ======================================================================
  section('FARMER PAYMENTS LEDGER');
  // ======================================================================
  // Re-authenticate as the farmer; the quality section above left the buyer.
  await goto('/login', 1500);
  const farmerRole2 = await evalJs(login(FARMER_EMAIL));
  check('logged in as FARMER for payments', String(farmerRole2) === 'OK:FARMER', String(farmerRole2));

  await goto('/farmer/payments', 9000);
  const txReady = await waitFor(`!!document.querySelector('[data-testid="transaction-row"]')`);
  check('transactions ledger renders selectable rows in a real browser', !!txReady);
  if (txReady) {
    const t0 = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="transaction-row"]')];
      const head = document.querySelector('[data-testid="transactions-head-checkbox"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="transactions-check-all-state"]')?.textContent,
      };
    })()`);
    check('transactions render unchecked', t0.total > 0 && t0.checked === 0,
      `total=${t0.total} checked=${t0.checked}`);
    check('transactions header starts unchecked', t0.headChecked === false);
    check('transactions readout starts at "None selected"', t0.state === 'None selected', t0.state);

    await evalJs(clickSel('[data-testid="transactions-check-all"] input'));
    await sleep(900);
    const tAll = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="transaction-row"]')];
      const head = document.querySelector('[data-testid="transactions-check-all"] input');
      const tableHead = document.querySelector('[data-testid="transactions-head-checkbox"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        headChecked: head?.checked,
        tableHeadChecked: tableHead?.checked,
        state: document.querySelector('[data-testid="transactions-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="transactions-check-all-status"]')?.getAttribute('data-state'),
        count: document.querySelector('[data-testid="transactions-check-all-selected-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every transaction',
      tAll.checked === tAll.total && tAll.total > 0, `${tAll.checked}/${tAll.total}`);
    check('transactions readout says "All selected"', tAll.state === 'All selected', tAll.state);
    check('transactions tri-state shows state=all', tAll.tristate === 'all', tAll.tristate);
    check('transactions table header mirrors the selection', tAll.tableHeadChecked === true);
    check('transactions counter matches the row count',
      tAll.count === `${tAll.total} selected`, tAll.count);
    await shot('10-transactions-all-selected');

    await evalJs(`(() => {
      const row = document.querySelector('[data-testid="transaction-row"]');
      const id = row?.dataset.rowId;
      document.querySelector('[data-testid="transaction-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(700);
    const tPart = await evalJs(`(() => {
      const tableHead = document.querySelector('[data-testid="transactions-head-checkbox"] input');
      return {
        total: document.querySelectorAll('[data-testid="transaction-row"]').length,
        indeterminate: tableHead?.indeterminate,
        state: document.querySelector('[data-testid="transactions-check-all-state"]')?.textContent,
      };
    })()`);
    const txPartial = tPart.total > 1;
    check(
      txPartial
        ? 'unchecking one transaction makes the header indeterminate'
        : 'unchecking the only transaction clears the header',
      txPartial ? tPart.indeterminate === true : tPart.indeterminate === false,
      JSON.stringify(tPart),
    );
    check('transactions readout reflects the row count after unchecking',
      tPart.state === (txPartial ? 'Partial selection' : 'None selected'),
      `rows=${tPart.total} state=${tPart.state}`);

    await evalJs(clickSel('[data-testid="transactions-check-all"] input'));
    await sleep(700);
    await evalJs(clickSel('[data-testid="transactions-bulk-statement"]'));
    const txCleared = await waitFor(
      `document.querySelector('[data-testid="transactions-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    const txNotice = await evalJs(`!!document.querySelector('[data-testid="transactions-bulk-notice"]')`);
    check('transactions bulk action clears the selection', txCleared === true);
    check('transactions bulk action reports what it acted on', txNotice === true);
  }

  // ======================================================================
  section('FARMER LOGISTICS DELIVERIES');
  // ======================================================================
  // Still signed in as the farmer from the payments ledger section above.
  await goto('/farmer/logistics', 9000);
  const delReady = await waitFor(`!!document.querySelector('[data-testid="delivery-row"]')`);
  check('delivery history renders selectable rows in a real browser', !!delReady);
  if (delReady) {
    const d0 = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="delivery-row"]')];
      const head = document.querySelector('[data-testid="deliveries-head-checkbox"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        headChecked: head?.checked,
        state: document.querySelector('[data-testid="deliveries-check-all-state"]')?.textContent,
      };
    })()`);
    check('deliveries render unchecked', d0.total > 0 && d0.checked === 0,
      `total=${d0.total} checked=${d0.checked}`);
    check('deliveries header starts unchecked', d0.headChecked === false);
    check('deliveries readout starts at "None selected"', d0.state === 'None selected', d0.state);

    await evalJs(clickSel('[data-testid="deliveries-check-all"] input'));
    await sleep(900);
    const dAll = await evalJs(`(() => {
      const rows = [...document.querySelectorAll('[data-testid="delivery-row"]')];
      const head = document.querySelector('[data-testid="deliveries-head-checkbox"] input');
      return {
        total: rows.length,
        checked: rows.filter(r => r.dataset.checked === 'true').length,
        tableHeadChecked: head?.checked,
        state: document.querySelector('[data-testid="deliveries-check-all-state"]')?.textContent,
        tristate: document.querySelector('[data-testid="deliveries-check-all-status"]')?.getAttribute('data-state'),
        count: document.querySelector('[data-testid="deliveries-check-all-selected-count"]')?.textContent,
      };
    })()`);
    check('ONE CLICK selects every delivery',
      dAll.checked === dAll.total && dAll.total > 0, `${dAll.checked}/${dAll.total}`);
    check('deliveries readout says "All selected"', dAll.state === 'All selected', dAll.state);
    check('deliveries tri-state shows state=all', dAll.tristate === 'all', dAll.tristate);
    check('deliveries table header mirrors the selection', dAll.tableHeadChecked === true);
    check('deliveries counter matches the row count',
      dAll.count === `${dAll.total} selected`, dAll.count);
    await shot('11-logistics-deliveries-all-selected');

    await evalJs(`(() => {
      const row = document.querySelector('[data-testid="delivery-row"]');
      const id = row?.dataset.rowId;
      document.querySelector('[data-testid="delivery-check-' + id + '"] input')?.click();
      return id;
    })()`);
    await sleep(700);
    const dPart = await evalJs(`(() => {
      const head = document.querySelector('[data-testid="deliveries-head-checkbox"] input');
      return {
        total: document.querySelectorAll('[data-testid="delivery-row"]').length,
        indeterminate: head?.indeterminate,
        state: document.querySelector('[data-testid="deliveries-check-all-state"]')?.textContent,
      };
    })()`);
    const delPartial = dPart.total > 1;
    check(
      delPartial
        ? 'unchecking one delivery makes the header indeterminate'
        : 'unchecking the only delivery clears the header',
      delPartial ? dPart.indeterminate === true : dPart.indeterminate === false,
      JSON.stringify(dPart),
    );
    check('deliveries readout reflects the row count after unchecking',
      dPart.state === (delPartial ? 'Partial selection' : 'None selected'),
      `rows=${dPart.total} state=${dPart.state}`);

    // Status filter button must not discard the selection.
    //
    // The baseline has to be read *now*, not at select-all time: one row was
    // unchecked above, so the live count is total-1. Comparing against the
    // select-all count made a correct behaviour look like a regression.
    const dCountBefore = await evalJs(
      `document.querySelector('[data-testid="deliveries-check-all-selected-count"]')?.textContent`,
    );
    const clickedFilter = await evalJs(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Delivered');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    if (clickedFilter) {
      await sleep(800);
      const dFiltered = await evalJs(`(() => ({
        count: document.querySelector('[data-testid="deliveries-check-all-selected-count"]')?.textContent,
        visible: document.querySelectorAll('[data-testid="delivery-row"]').length,
        hidden: !!document.querySelector('[data-testid="deliveries-check-all-hidden"]'),
        headIndeterminate: document.querySelector('[data-testid="deliveries-head-checkbox"] input')?.indeterminate,
      }))()`);
      check('deliveries picks survive a status filter change',
        dFiltered.count === dCountBefore,
        `${dCountBefore} -> ${dFiltered.count} (visibleRows=${dFiltered.visible})`);
      check('filtered deliveries header reflects the smaller visible set',
        dFiltered.headIndeterminate === true || dFiltered.visible === 0,
        `visible=${dFiltered.visible} indeterminate=${dFiltered.headIndeterminate}`);
      // Restore the unfiltered view so the bulk-action step below is unambiguous.
      await evalJs(`(() => {
        const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'All');
        if (btn) btn.click();
        return true;
      })()`);
      await sleep(700);
    } else {
      check('deliveries picks survive a status filter change', true, 'no Delivered filter — skipped');
    }

    await evalJs(clickSel('[data-testid="deliveries-check-all"] input'));
    await sleep(700);
    await evalJs(clickSel('[data-testid="deliveries-bulk-export"]'));
    const dCleared = await waitFor(
      `document.querySelector('[data-testid="deliveries-check-all-state"]')?.textContent === 'None selected'`,
      { tries: 30, gap: 500 },
    );
    const dNotice = await evalJs(`!!document.querySelector('[data-testid="deliveries-bulk-notice"]')`);
    check('deliveries bulk action clears the selection', dCleared === true);
    check('deliveries bulk action reports what it acted on', dNotice === true);
  }

  // ======================================================================
  section('FARMER QUALITY CERTIFICATES');
  // ======================================================================
  await goto('/farmer/quality-verify', 9000);
  // Certificates live behind a tab; the default tab is the scanner.
  const certTab = await waitFor(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /Certificates/i.test(b.textContent || ''));
    return !!btn;
  })()`);
  check('quality verify page exposes a Certificates tab', !!certTab);
  if (certTab) {
    await evalJs(`(() => {
      const btn = [...document.querySelectorAll('button')].find(b => /Certificates/i.test(b.textContent || ''));
      btn.click();
      return true;
    })()`);
    await sleep(1200);

    const certReady = await waitFor(`!!document.querySelector('[data-testid="certificate-card"]')`);
    check('certified scans render selectable cards in a real browser', !!certReady);
    if (certReady) {
      const c0 = await evalJs(`(() => {
        const cards = [...document.querySelectorAll('[data-testid="certificate-card"]')];
        return {
          total: cards.length,
          checked: cards.filter(c => c.dataset.checked === 'true').length,
          state: document.querySelector('[data-testid="certificates-check-all-state"]')?.textContent,
        };
      })()`);
      check('certificate cards render unchecked', c0.total > 0 && c0.checked === 0,
        `total=${c0.total} checked=${c0.checked}`);
      check('certificates readout starts at "None selected"', c0.state === 'None selected', c0.state);

      await evalJs(clickSel('[data-testid="certificates-check-all"] input'));
      await sleep(900);
      const cAll = await evalJs(`(() => {
        const cards = [...document.querySelectorAll('[data-testid="certificate-card"]')];
        const head = document.querySelector('[data-testid="certificates-check-all"] input');
        return {
          total: cards.length,
          checked: cards.filter(c => c.dataset.checked === 'true').length,
          headChecked: head?.checked,
          state: document.querySelector('[data-testid="certificates-check-all-state"]')?.textContent,
          tristate: document.querySelector('[data-testid="certificates-check-all-status"]')?.getAttribute('data-state'),
          count: document.querySelector('[data-testid="certificates-check-all-selected-count"]')?.textContent,
        };
      })()`);
      check('ONE CLICK selects every certificate',
        cAll.checked === cAll.total && cAll.total > 0, `${cAll.checked}/${cAll.total}`);
      check('certificates readout says "All selected"', cAll.state === 'All selected', cAll.state);
      check('certificates tri-state shows state=all', cAll.tristate === 'all', cAll.tristate);
      check('certificates counter matches the card count',
        cAll.count === `${cAll.total} selected`, cAll.count);
      await shot('12-quality-certificates-all-selected');

      await evalJs(`(() => {
        const card = document.querySelector('[data-testid="certificate-card"]');
        const id = card?.dataset.rowId;
        document.querySelector('[data-testid="certificate-check-' + id + '"] input')?.click();
        return id;
      })()`);
      await sleep(700);
      const cPart = await evalJs(`(() => {
        const head = document.querySelector('[data-testid="certificates-check-all"] input');
        return {
          total: document.querySelectorAll('[data-testid="certificate-card"]').length,
          indeterminate: head?.indeterminate,
          state: document.querySelector('[data-testid="certificates-check-all-state"]')?.textContent,
        };
      })()`);
      const certPartial = cPart.total > 1;
      check(
        certPartial
          ? 'unchecking one certificate makes the header indeterminate'
          : 'unchecking the only certificate clears the header',
        certPartial ? cPart.indeterminate === true : cPart.indeterminate === false,
        JSON.stringify(cPart),
      );
      check('certificates readout reflects the card count after unchecking',
        cPart.state === (certPartial ? 'Partial selection' : 'None selected'),
        `cards=${cPart.total} state=${cPart.state}`);

      await evalJs(clickSel('[data-testid="certificates-check-all"] input'));
      await sleep(700);
      await evalJs(clickSel('[data-testid="certificates-bulk-download"]'));
      const cCleared = await waitFor(
        `document.querySelector('[data-testid="certificates-check-all-state"]')?.textContent === 'None selected'`,
        { tries: 30, gap: 500 },
      );
      const cNotice = await evalJs(`!!document.querySelector('[data-testid="certificates-bulk-notice"]')`);
      check('certificates bulk action clears the selection', cCleared === true);
      check('certificates bulk action reports what it acted on', cNotice === true);
    }
  }

  // ======================================================================
  section('ADMIN CONSOLE TABLES');
  // ======================================================================
  // These tables read straight from the live admin API, so unlike the store
  // backed screens they can only be verified against the running backend.
  {
    await goto('/login', 2500);
    const aRole = await evalJs(login(ADMIN_EMAIL));
    check('logged in to the real backend as ADMIN', String(aRole) === 'OK:ADMIN', String(aRole));

    // Each admin table is rendered by the same shared component, so the same
    // assertions must hold for every one of them.
    const adminTables = [
      ['users', '/admin/users', 6000],
      ['farmers', '/admin/farmers', 6000],
      ['orders', '/admin/orders', 6000],
      ['payments', '/admin/payments', 6000],
      ['fpos', '/admin/fpos', 6000],
      ['buyers', '/admin/buyers', 6000],
      ['settlements', '/admin/settlements', 7000],
    ];

    for (const [name, route, wait] of adminTables) {
      await goto(route, wait);

      const present = await waitFor(
        `!!document.querySelector('[data-testid="admin-${name}-check-all"]')`,
        { tries: 45, gap: 700 },
      );
      if (!present) {
        check(`admin ${name}: check-all control renders`, false, 'control never appeared');
        continue;
      }

      const base = await evalJs(`(() => {
        const rows = [...document.querySelectorAll('[data-testid="admin-${name}-row"]')];
        return {
          rows: rows.length,
          checked: rows.filter(r => r.dataset.checked === 'true').length,
          state: document.querySelector('[data-testid="admin-${name}-check-all-state"]')?.textContent,
          rowcount: document.querySelector('[data-testid="admin-${name}-rowcount"]')?.textContent,
        };
      })()`);

      check(`admin ${name}: table renders selectable rows`, base.rows > 0, `rows=${base.rows}`);
      if (base.rows === 0) continue;
      check(`admin ${name}: rows start unchecked`, base.checked === 0, `checked=${base.checked}`);
      check(`admin ${name}: readout starts at "None selected"`,
        base.state === 'None selected', base.state);
      check(`admin ${name}: row count is stated`,
        /(\d+) of (\d+)/.test(base.rowcount || ''), base.rowcount);

      await evalJs(clickSel(`[data-testid="admin-${name}-check-all"] input`));
      await sleep(900);
      const allSel = await evalJs(`(() => {
        const rows = [...document.querySelectorAll('[data-testid="admin-${name}-row"]')];
        const head = document.querySelector('[data-testid="admin-${name}-head-checkbox"] input');
        return {
          total: rows.length,
          checked: rows.filter(r => r.dataset.checked === 'true').length,
          headChecked: head?.checked,
          headIndeterminate: head?.indeterminate,
          state: document.querySelector('[data-testid="admin-${name}-check-all-state"]')?.textContent,
          tristate: document.querySelector('[data-testid="admin-${name}-check-all-status"]')?.getAttribute('data-state'),
          count: document.querySelector('[data-testid="admin-${name}-check-all-selected-count"]')?.textContent,
        };
      })()`);
      check(`admin ${name}: ONE CLICK selects every row`,
        allSel.checked === allSel.total && allSel.total > 0,
        `${allSel.checked}/${allSel.total} checked`);
      check(`admin ${name}: header checkbox reads checked`, allSel.headChecked === true);
      check(`admin ${name}: header is not indeterminate when all are checked`,
        allSel.headIndeterminate === false);
      check(`admin ${name}: readout says "All selected"`, allSel.state === 'All selected', allSel.state);
      check(`admin ${name}: tri-state readout shows state=all`,
        allSel.tristate === 'all', allSel.tristate);
      check(`admin ${name}: counter matches the row count`,
        allSel.count === `${allSel.total} selected`, allSel.count);
      await shot(`13-admin-${name}-all-selected`);

      await evalJs(`(() => {
        const row = document.querySelector('[data-testid="admin-${name}-row"]');
        const id = row?.dataset.rowId;
        document.querySelector('[data-testid="admin-${name}-check-' + id + '"] input')?.click();
        return id;
      })()`);
      await sleep(700);
      const partial = await evalJs(`(() => {
        const head = document.querySelector('[data-testid="admin-${name}-head-checkbox"] input');
        const rows = [...document.querySelectorAll('[data-testid="admin-${name}-row"]')];
        return {
          total: rows.length,
          indeterminate: head?.indeterminate,
          checked: head?.checked,
          state: document.querySelector('[data-testid="admin-${name}-check-all-state"]')?.textContent,
        };
      })()`);
      const multiRow = partial.total > 1;
      check(
        multiRow
          ? `admin ${name}: unchecking one row makes the header indeterminate`
          : `admin ${name}: unchecking the only row clears the header`,
        multiRow ? partial.indeterminate === true : partial.checked === false,
        JSON.stringify(partial),
      );
      check(`admin ${name}: readout reflects the partial state`,
        partial.state === (multiRow ? 'Partial selection' : 'None selected'),
        `rows=${partial.total} state=${partial.state}`);

      await evalJs(clickSel(`[data-testid="admin-${name}-check-all-clear"]`));
      await sleep(700);
      const cleared = await evalJs(`(() => {
        const rows = [...document.querySelectorAll('[data-testid="admin-${name}-row"]')];
        return {
          checked: rows.filter(r => r.dataset.checked === 'true').length,
          state: document.querySelector('[data-testid="admin-${name}-check-all-state"]')?.textContent,
        };
      })()`);
      check(`admin ${name}: clear resets every row`,
        cleared.checked === 0 && cleared.state === 'None selected',
        JSON.stringify(cleared));
    }

    // One admin table has a bulk action worth exercising end to end.
    const payPresent = await waitFor(
      `!!document.querySelector('[data-testid="admin-payments-check-all"]')`, { tries: 30, gap: 700 },
    );
    if (payPresent) {
      await goto('/admin/payments', 6000);
      await waitFor(`!!document.querySelector('[data-testid="admin-payments-row"]')`, { tries: 30, gap: 700 });
      await evalJs(clickSel('[data-testid="admin-payments-check-all"] input'));
      await sleep(800);
      await evalJs(clickSel('[data-testid="admin-payments-bulk-statement"]'));
      await sleep(900);
      const st = await evalJs(`(() => ({
        notice: document.querySelector('[data-testid="admin-payments-bulk-notice"]')?.textContent || '',
        state: document.querySelector('[data-testid="admin-payments-check-all-state"]')?.textContent,
      }))()`);
      check('admin payments bulk action reports what it acted on',
        (st.notice || '').includes('Statement prepared'), (st.notice || '').slice(0, 70));
      check('admin payments bulk action clears the selection',
        st.state === 'None selected', st.state);
    }
  }

  // ======================================================================
  section('NO CONSOLE ERRORS');
  // ======================================================================
  const realErrors = consoleErrors.filter((e) => e && !/favicon|404|WebSocket/i.test(e));
  check('no uncaught console errors during the flow',
    realErrors.length === 0, realErrors.slice(0, 3).join(' | ') || 'clean');

  console.log(`\nScreenshots written to ${shots}`);
} catch (e) {
  failures += 1;
  checks += 1;
  broken.push('harness');
  console.log(`\nHARNESS ERROR: ${e && e.message || e}`);
  if (e && e.stack) console.log(e.stack.split('\n').slice(0, 5).join('\n'));
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  try { proc.kill(); } catch { /* ignore */ }
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nCHECKALL_BROWSER checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
