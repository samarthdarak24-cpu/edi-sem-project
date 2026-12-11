// FPO Inventory + FPO Farmers screen probe.
//
// Drives the real app in headless Chrome (CDP) and checks two things:
//   1. the "check all" selection system behaves (header tri-state, readout)
//   2. values the API actually returns are rendered on screen (not dropped)
//
// Read-only: no application source is modified.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'http://localhost:5173';
const API = 'http://localhost:3011';
const PORT = 9421; // distinct from other agents
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FPO_EMAIL = 'sahyadri@kisanexus.com';
const PW = 'password123';

const CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chrome = CANDIDATES.find((c) => existsSync(c));
if (!chrome) { console.log('NO_BROWSER'); process.exit(0); }

const findings = [];
const passed = [];
function pass(label) { passed.push(label); console.log(`  PASS  ${label}`); }
function bug(o) { findings.push(o); console.log(`  BUG   ${o.screen} :: ${o.title}`); }

// ---- API side: get a token and hit the endpoints directly ------------------
let token = '';
let apiInv = null, apiFarmers = null, apiProfile = null, apiListings = null, apiCrops = null;
try {
  const lr = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: FPO_EMAIL, password: PW }),
  });
  const lj = await lr.json();
  token = lj.token;
  const H = { Authorization: `Bearer ${token}` };
  apiInv = await (await fetch(`${API}/api/fpo/inventory`, { headers: H })).json();
  apiFarmers = await (await fetch(`${API}/api/fpo/farmers`, { headers: H })).json();
  apiProfile = await (await fetch(`${API}/api/fpo/profile`, { headers: H })).json();
  apiListings = await (await fetch(`${API}/api/fpo/listings`, { headers: H })).json();
  apiCrops = await (await fetch(`${API}/api/crops`, { headers: H })).json();
} catch (e) {
  console.log('API_PREFLIGHT_FAILED', String(e));
}

// ---- browser ---------------------------------------------------------------
const profile = mkdtempSync(join(tmpdir(), 'farmlink-fpo-'));
const proc = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profile}`, '--window-size=1440,1200', 'about:blank',
], { stdio: 'ignore' });

let ws; let msgId = 0; const pending = new Map();
function send(method, params = {}, timeout = 25000) {
  const id = ++msgId;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    try { ws.send(JSON.stringify({ id, method, params })); }
    catch (e) { pending.delete(id); rej(e); return; }
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error(`timeout ${method}`)); } }, timeout);
  });
}
async function evalJs(expression, timeout = 25000) {
  let lastErr;
  for (let i = 0; i < 3; i += 1) {
    try {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeout);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'evaluate failed');
      return r.result?.value;
    } catch (e) { lastErr = e; if (!/^timeout/.test(e.message)) throw e; await sleep(700); }
  }
  throw lastErr;
}
async function goto(path, waitMs = 6000) {
  await send('Page.navigate', { url: `${APP}${path}` }, 30000);
  await sleep(waitMs);
}
async function waitFor(expr, { tries = 50, gap = 700 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const v = await evalJs(`(() => { try { return ${expr}; } catch { return null; } })()`);
    if (v) return v;
    await sleep(gap);
  }
  return null;
}
const clickSel = (s) => `(() => { const el = document.querySelector(${JSON.stringify(s)}); if (!el) return 'NO_EL'; el.click(); return 'CLICKED'; })()`;
const setInput = (s, v) => `(() => {
  const el = document.querySelector(${JSON.stringify(s)});
  if (!el) return 'NO_EL';
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(v)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return 'SET';
})()`;
const login = (email) => `(async () => {
  const res = await fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email: ${JSON.stringify(email)}, password: 'password123' }) });
  const j = await res.json();
  if (!j.token) return 'NO_TOKEN';
  localStorage.setItem('kn_token', j.token);
  localStorage.setItem('kisanexus_token', j.token);
  localStorage.setItem('kisanexus_user', JSON.stringify(j.user));
  return 'OK:' + j.user.role;
})()`;

const consoleErrors = [];

try {
  let targets = null;
  for (let i = 0; i < 60; i += 1) {
    await sleep(400);
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json(); if (targets?.length) break; } catch {}
  }
  if (!targets?.length) throw new Error('no browser target');
  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  ws.addEventListener('message', (ev) => {
    let m; try { m = JSON.parse(ev.data); } catch { return; }
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
      consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });
  await send('Page.enable'); await send('Runtime.enable');

  // login
  await goto('/login', 2500);
  const role = await evalJs(login(FPO_EMAIL));
  console.log('LOGIN ROLE:', role);

  // helper: dump store state the screens read from
  const storeProbe = () => evalJs(`(() => {
    try {
      const s = window.__KN_STORE__ || window.db || null;
      return null; // store not exposed globally; use DOM instead
    } catch { return null; }
  })()`);

  /* ==================== /fpo/inventory ==================== */
  console.log('\n=== /fpo/inventory ===');
  await goto('/fpo/inventory', 7000);
  const invReady = await waitFor(`!!document.querySelector('[data-testid="check-all-panel"]')`);
  if (!invReady) throw new Error('inventory never rendered');
  pass('inventory screen renders (check-all panel present)');

  // raw row text
  const invRows = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return {
      count: rows.length,
      texts: rows.map(r => r.innerText.replace(/\\s+/g,' ').trim()).slice(0, 6),
      rowIds: rows.map(r => r.dataset.rowId).slice(0, 4),
    };
  })()`);
  console.log('inventory rows:', JSON.stringify(invRows, null, 2));

  // check-all behaviour
  const st0 = await evalJs(`document.querySelector('[data-testid="check-all-panel-state"]')?.textContent`);
  if (st0 === 'None selected') pass('inventory status starts at "None selected"'); else bug({ screen: '/fpo/inventory', title: `status init was "${st0}"`, api: 'None selected', ui: st0, selector: '[data-testid="check-all-panel-state"]', severity: 'minor' });

  await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
  await sleep(800);
  const all = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    const h = document.querySelector('[data-testid="check-all-panel-select-all"] input');
    return {
      total: rows.length, checked: rows.filter(r => r.dataset.checked === 'true').length,
      headChecked: h?.checked, headInd: h?.indeterminate,
      state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent,
      bar: document.querySelector('[data-testid="check-all-panel-bar"]') !== null,
      count: document.querySelector('[data-testid="check-all-panel-count"]')?.textContent,
    };
  })()`);
  console.log('inventory after select-all:', JSON.stringify(all));
  if (all.checked === all.total && all.total > 0) pass('ONE click selects every inventory row'); else bug({ screen: '/fpo/inventory', title: 'select-all header click did not select every row', api: `expected ${all.total}`, ui: `${all.checked} checked`, selector: '[data-testid="check-all-panel-select-all"] input', severity: 'blocker' });
  if (all.state === 'All selected') pass('inventory readout "All selected"'); else bug({ screen: '/fpo/inventory', title: `readout after select-all "${all.state}"`, api: 'All selected', ui: all.state, selector: '[data-testid="check-all-panel-state"]', severity: 'major' });
  if (all.bar === true) pass('inventory bulk-action bar appears');

  // partial
  const un = await evalJs(`(() => {
    const r = document.querySelector('[data-testid="check-all-panel-row"]');
    const id = r?.dataset.rowId;
    document.querySelector('[data-testid="check-all-panel-row-check-' + id + '"] input')?.click();
    return id;
  })()`);
  await sleep(700);
  const part = await evalJs(`(() => {
    const h = document.querySelector('[data-testid="check-all-panel-select-all"] input');
    return { headChecked: h?.checked, headInd: h?.indeterminate, state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent };
  })()`);
  console.log('inventory partial:', JSON.stringify(part), 'unchecked row', un);
  if (part.headChecked === false && part.headInd === true) pass('inventory header goes indeterminate (DOM property) on partial');
  else bug({ screen: '/fpo/inventory', title: 'header not indeterminate when some-but-not-all selected', api: 'indeterminate=true', ui: `checked=${part.headChecked} ind=${part.headInd}`, selector: '[data-testid="check-all-panel-select-all"] input', severity: 'major' });
  if (part.state === 'Partial selection') pass('inventory readout "Partial selection"'); else bug({ screen: '/fpo/inventory', title: `partial readout "${part.state}"`, api: 'Partial selection', ui: part.state, selector: '[data-testid="check-all-panel-state"]', severity: 'major' });

  // clear
  await evalJs(clickSel('[data-testid="check-all-panel-clear"]'));
  await sleep(700);
  const clr = await evalJs(`(() => ({ state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent, bar: !!document.querySelector('[data-testid="check-all-panel-bar"]') }))()`);
  if (clr.state === 'None selected' && clr.bar === false) pass('inventory clear empties selection and hides bar'); else bug({ screen: '/fpo/inventory', title: 'clear did not empty selection/hide bar', api: 'None selected + no bar', ui: JSON.stringify(clr), selector: '[data-testid="check-all-panel-clear"]', severity: 'minor' });

  // open detail modal to see value / storageLocation
  const modal = await evalJs(`(() => {
    const btns = [...document.querySelectorAll('[data-testid="check-all-panel-row"] button')];
    const b = btns.find(x => /View/.test(x.textContent));
    if (!b) return 'NO_BTN';
    b.click(); return 'OK';
  })()`);
  await sleep(600);
  const detail = await evalJs(`(() => {
    const boxes = [...document.querySelectorAll('.fixed.inset-0 .grid.grid-cols-2 > div')];
    const kv = {};
    boxes.forEach(b => { const lb = b.querySelector('span'); const vs = [...b.querySelectorAll('span')]; if (vs.length >= 2) kv[vs[0].textContent.trim()] = vs[1].textContent.trim(); });
    return kv;
  })()`);
  console.log('inventory detail modal kv:', JSON.stringify(detail));
  const invRowText = invRows.texts.join(' | ');
  // API inventory values
  const apiInvRows = apiInv?.data?.inventory ?? [];
  const apiWheat = apiInvRows.find(r => r.cropName === 'Wheat');
  const apiSoy = apiInvRows.find(r => r.cropName === 'Soybean');
  // variety should be "Sharbati" / "JS-9304" per /crops; UI shows item.variety
  if (apiWheat && apiWheat.value != null) {
    // value is not rendered in the row; check modal / any ₹ with digits
    const valueShown = /₹\s?[\d,]{4,}/.test(invRowText) || Object.values(detail).some(v => /[\d,]{5,}/.test(v) && /₹/.test(v));
    if (!valueShown) {
      // value in inventory maps to i.value -> InventoryRow.value, but row cells never render it; still record observation
      console.log('NOTE: inventory .value mapped into store but no ₹ cell visible in row/modal:', apiWheat.value);
    }
  }
  // variety check: expect crop variety not duplicated
  const varietyDup = /Wheat · Wheat|Soybean · Soybean/.test(invRowText);
  if (varietyDup) {
    bug({
      screen: '/fpo/inventory', route: '/fpo/inventory',
      title: 'variety shows the crop name repeated instead of the real variety',
      api: `Wheat variety="Sharbati", Soybean variety="JS-9304" (/api/crops)`,
      ui: invRowText.match(/[A-Za-z]+ · [A-Za-z]+/g)?.join(', ') ?? invRowText,
      selector: 'row second line `{item.variety} · {item.batchNo}`',
      severity: 'major',
    });
  } else if (/Sharbati|JS-9304/.test(invRowText)) {
    pass('inventory variety renders real crop variety');
  } else {
    console.log('inventory variety unclear, row text:', invRowText.slice(0, 300));
  }

  /* ==================== /fpo/farmers ==================== */
  console.log('\n=== /fpo/farmers ===');
  await goto('/fpo/farmers', 8000);
  const fReady = await waitFor(`!!document.querySelector('[data-testid="check-all-panel-row"]')`, { tries: 60 });
  if (!fReady) throw new Error('farmers never rendered rows');

  const fRows = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    return { count: rows.length, texts: rows.map(r => r.innerText.replace(/\\s+/g,' ').trim()) };
  })()`);
  console.log('farmers rows:', JSON.stringify(fRows, null, 2));

  // check-all
  await evalJs(clickSel('[data-testid="check-all-panel-select-all"] input'));
  await sleep(800);
  const fAll = await evalJs(`(() => {
    const rows = [...document.querySelectorAll('[data-testid="check-all-panel-row"]')];
    const h = document.querySelector('[data-testid="check-all-panel-select-all"] input');
    return { total: rows.length, checked: rows.filter(r => r.dataset.checked === 'true').length,
      headInd: h?.indeterminate, state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent,
      bulk: !!document.querySelector('[data-testid="bulk-message"]') };
  })()`);
  console.log('farmers select-all:', JSON.stringify(fAll));
  if (fAll.checked === fAll.total && fAll.total > 0) pass('ONE click selects every farmer row');
  if (fAll.state === 'All selected') pass('farmers readout "All selected"');
  if (fAll.bulk === true) pass('farmer bulk actions appear with selection');
  // partial
  await evalJs(`(() => { const r = document.querySelector('[data-testid="check-all-panel-row"]'); const id = r?.dataset.rowId; document.querySelector('[data-testid="check-all-panel-row-check-'+id+'"] input')?.click(); return id; })()`);
  await sleep(700);
  const fPart = await evalJs(`(() => { const h = document.querySelector('[data-testid="check-all-panel-select-all"] input'); return { headChecked: h?.checked, headInd: h?.indeterminate, state: document.querySelector('[data-testid="check-all-panel-state"]')?.textContent }; })()`);
  if (fPart.headChecked === false && fPart.headInd === true && fPart.state === 'Partial selection') pass('farmers header indeterminate + "Partial selection"');
  else bug({ screen: '/fpo/farmers', title: 'farmers partial-selection state wrong', api: 'indeterminate=true / "Partial selection"', ui: JSON.stringify(fPart), selector: '[data-testid="check-all-panel-select-all"] input', severity: 'major' });

  // open View modal to read phone / landArea / village (backend fields)
  await evalJs(clickSel('[data-testid="check-all-panel-clear"]'));
  await sleep(400);
  const opened = await evalJs(`(() => {
    const b = [...document.querySelectorAll('[data-testid="check-all-panel-row"] button')].find(x => /View/.test(x.textContent));
    if (!b) return 'NO'; b.click(); return 'OK';
  })()`);
  await sleep(700);
  const fDetail = await evalJs(`(() => {
    const boxes = [...document.querySelectorAll('.fixed.inset-0 .grid.grid-cols-2 > div')];
    const kv = {};
    boxes.forEach(b => { const vs = [...b.querySelectorAll('span')]; if (vs.length >= 2) kv[vs[0].textContent.trim()] = vs[1].textContent.trim(); });
    const header = document.querySelector('.fixed.inset-0 h3')?.textContent;
    const sub = document.querySelector('.fixed.inset-0 p')?.textContent;
    return { header, sub, kv };
  })()`);
  console.log('farmer detail modal:', JSON.stringify(fDetail));

  // API farmer fields
  const apiF = apiFarmers?.data?.farmers?.[0];
  console.log('API farmer[0]:', JSON.stringify(apiF));
  // Sub-line in the row shows `farmer.id · crops` — check for raw cuid instead of name
  const idLikeInRow = fRows.texts.some(t => /cm[a-z0-9]{20,}/.test(t));
  if (idLikeInRow) {
    bug({
      screen: '/fpo/farmers', route: '/fpo/farmers',
      title: 'farmer row shows a raw backend id (cuid) where a human name/code belongs',
      api: `farmerId="${apiF?.farmerId}", name="${apiF?.name}", id="${apiF?.id}"`,
      ui: fRows.texts.join(' || '),
      selector: '[data-testid="check-all-panel-row"] second line (farmer.id)',
      severity: 'major',
    });
  }
  // Phone: API returns phone -> store phone is user?.phone which backend-sync sets to '' for FARMER users
  if (apiF?.phone && !fDetail.kv?.Phone) {
    bug({
      screen: '/fpo/farmers', route: '/fpo/farmers',
      title: 'member farmer phone from API is not rendered (blank in detail modal)',
      api: `phone="${apiF.phone}"`,
      ui: `Phone cell = "${fDetail.kv?.Phone ?? '(absent)'}"`,
      selector: 'Farmer detail modal > "Phone" card',
      severity: 'major',
    });
  } else if (apiF?.phone && fDetail.kv?.Phone) {
    if (fDetail.kv.Phone.trim() === '') {
      bug({ screen: '/fpo/farmers', title: 'phone renders empty despite API value', api: `phone="${apiF.phone}"`, ui: '(empty)', selector: '"Phone" card', severity: 'major' });
    } else pass('farmer phone renders in detail modal');
  }
  // landArea: API farmer payload has no landArea/totalLandArea for members; store falls back to '—'
  if (fDetail.kv?.['Land Area'] === '—') {
    console.log('landArea shows "—" (member farmer payload has no land area field)');
  }
  // Join date
  if (fDetail.kv?.['Join Date']) console.log('joinDate:', fDetail.kv['Join Date']);

  /* ==================== /fpo/produce ==================== */
  console.log('\n=== /fpo/produce ===');
  await goto('/fpo/produce', 7000);
  const prod = await evalJs(`(() => {
    const body = document.body.innerText;
    const table = document.querySelector('table');
    return { hasTable: !!table, rows: table ? [...table.querySelectorAll('tbody tr')].map(r => r.innerText.replace(/\\s+/g,' ').trim()).slice(0,8) : [], empty: /No inventory\\. Aggregate produce from farmers first\\./.test(body) };
  })()`);
  console.log('produce page:', JSON.stringify(prod));
  if (prod.empty && (apiInvRows.length > 0)) {
    bug({
      screen: '/fpo/produce', route: '/fpo/produce',
      title: 'Produce > Inventory tab shows "No inventory" while /api/fpo/inventory returns stock',
      api: `inventory total=${apiInv?.data?.total}, Wheat available=${apiWheat?.available}, Soybean available=${apiSoy?.available}`,
      ui: 'No inventory. Aggregate produce from farmers first.',
      selector: 'FpoProducePage overview table empty row',
      severity: 'major',
    });
  } else if (prod.rows.length) {
    pass('produce inventory table renders rows');
  }

  /* ==================== /fpo/stock-hub ==================== */
  console.log('\n=== /fpo/stock-hub ===');
  await goto('/fpo/stock-hub', 6000);
  const hub = await evalJs(`(() => ({ text: document.body.innerText.replace(/\\s+/g,' ').slice(0, 400) }))()`);
  console.log('stock-hub text:', JSON.stringify(hub));
  if (/No aggregation batches yet/.test(hub.text)) {
    console.log('stock-hub: no batches (API /fpo/aggregation returns [] — consistent)');
  }

  /* ==================== console errors ==================== */
  console.log('\n=== CONSOLE ERRORS (raw) ===');
  const raw = consoleErrors.filter(Boolean);
  console.log(raw.length ? raw.slice(0, 20).join('\n---\n') : '(none)');
} catch (e) {
  console.log('\nHARNESS ERROR:', e?.message || e);
} finally {
  console.log('\n=== FINDINGS JSON ===');
  console.log(JSON.stringify({ findings, passed }, null, 2));
  try { ws?.close(); } catch {}
  try { proc.kill(); } catch {}
  await sleep(400);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
