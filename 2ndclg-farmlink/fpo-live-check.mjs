// ============================================================================
// FPO live-data regression check.
//
// backend-sync keys an FPO's rows by its real profile id
// (`fpoId = p.id ?? currentUser.id`) and REPLACES db.fpoFarmers / db.inventory.
// The FPO screens used to filter on the seeded demo id 'FPO01', which can never
// match a synced row — so member/inventory/quality/payment pages rendered empty.
//
// This asserts the session resolver returns the live id and that the rendered
// pages actually show rows fetched from the backend.
//
// Run:  node fpo-live-check.mjs
// ============================================================================

import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const API = process.env.API || 'http://localhost:3011';

const realFetch = globalThis.fetch;
function liveFetch(input, init) {
  let url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (url.startsWith('/')) url = API + url;
  return realFetch(url, init);
}
globalThis.fetch = liveFetch;
if (globalThis.window) globalThis.window.fetch = liveFetch;

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

let checks = 0;
let failures = 0;
function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const res = await realFetch(`${API}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'fpo@demo.com', password: 'password123' }),
});
const { token, user } = await res.json();
localStorage.setItem('kn_token', token);
localStorage.setItem('kisanexus_token', token);
localStorage.setItem('kn_user', JSON.stringify(user));
localStorage.setItem('kisanexus_user', JSON.stringify(user));
localStorage.setItem('kn_role', 'fpo');

const store = await vite.ssrLoadModule('/src/system/store.ts');
await store.whenReady;
const sync = await vite.ssrLoadModule('/src/system/backend-sync.ts');
const fpoLive = await vite.ssrLoadModule('/src/components/dashboard/fpoLive.ts');
const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');

await sync.syncNow();
const db = store.db;

// ── 1. The resolver must return the live FPO id, not the seeded demo id ──────
const liveFpoId = fpoLive.currentFpoId();
check('currentFpoId() resolves a live id', liveFpoId && liveFpoId !== 'FPO01', `id=${liveFpoId}`);

// ── 2. Synced rows must be keyed by that id ─────────────────────────────────
const memberIds = [...new Set(db.fpoFarmers.map((m) => m.fpoId))];
check('db.fpoFarmers keyed by live fpo id', memberIds.length === 1 && memberIds[0] === liveFpoId,
  `keys=${memberIds.join(', ')}`);
check('db.fpoFarmers has rows', db.fpoFarmers.length > 0, `${db.fpoFarmers.length} rows`);

const invIds = [...new Set(db.inventory.map((i) => i.fpoId).filter(Boolean))];
check('db.inventory keyed by live fpo id', invIds.length === 1 && invIds[0] === liveFpoId,
  `keys=${invIds.join(', ')}`);

// The seeded demo id must match nothing now — that was the bug.
check('legacy FPO01 matches no synced rows',
  db.fpoFarmers.filter((m) => m.fpoId === 'FPO01').length === 0,
  `matches=${db.fpoFarmers.filter((m) => m.fpoId === 'FPO01').length}`);

// ── 3. Backend member names must reach the rendered page ────────────────────
const memResp = await realFetch(`${API}/api/fpo/farmers`, {
  headers: { Authorization: `Bearer ${token}` },
}).then((x) => x.json());
const backendFarmers = memResp?.data?.farmers ?? memResp?.farmers ?? [];
const backendNames = backendFarmers.map((f) => f.name).filter(Boolean);
check('backend returned FPO members', backendNames.length > 0, `${backendNames.length} members`);

const host = document.getElementById('root');
async function mountText(Component, route) {
  const container = document.createElement('div');
  host.appendChild(container);
  let root;
  try {
    const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
    const { AuthProvider } = await vite.ssrLoadModule('/src/system/AuthContext.tsx');
    await act(async () => {
      root = createRoot(container);
      root.render(
        React.createElement(SystemProvider, null,
          React.createElement(AuthProvider, null,
            React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(Component))))
      );
    });
    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 70)); });
    }
    return (container.textContent || '').replace(/\s+/g, ' ').trim();
  } finally {
    await act(async () => { root?.unmount(); });
    container.remove();
  }
}

const PAGES = [
  ['farmers', () => dash.FpoPages.Farmers, '/fpo/farmers'],
  ['inventory', () => dash.FpoPages.Inventory, '/fpo/inventory'],
  ['quality', () => dash.FpoPages.Quality, '/fpo/quality'],
  ['payments', () => dash.FpoPages.Payments, '/fpo/payments'],
];

// Prisma cuids (25-char `cm…`) only ever come from the live backend — the demo
// seed uses readable ids like F101 / PL2003 / BATCH-001. Finding one in the DOM
// proves synced rows reached the page. Backend order refs count as well.
// No word boundaries: the DOM concatenates ids with adjacent text
// (e.g. "FF101cmudv40pp000nyiw0evev45qsActive").
const LIVE_TOKEN = /cm[a-z0-9]{20,}|KNX-[A-Z0-9-]+/;

for (const [label, get, route] of PAGES) {
  const text = await mountText(get(), route);
  const m = text.match(LIVE_TOKEN);
  check(`fpo/${label} renders live backend rows`, Boolean(m),
    m ? `live token: ${m[0].slice(0, 30)}` : `${text.length} chars, no live token`);
}

console.log(`\nFPO_LIVE checks=${checks} failures=${failures}`);
await vite.close();
process.exit(failures ? 1 : 0);
