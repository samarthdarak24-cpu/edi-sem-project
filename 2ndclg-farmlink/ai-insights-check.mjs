// ============================================================================
// AI Insights pages — live-data regression check.
//
// Both AI Insights pages used to render hardcoded fixtures:
//   FPO   : canned insight cards, a fixed price chart, a hardcoded buyer list,
//           and a wastage panel that even used Math.random()  (fpoData.ts)
//   BUYER : two hardcoded chart series (PRICE_FORECAST_DATA / DEMAND_FORECAST)
//
// They now derive everything from the live API + store. This asserts each page
// renders, none of the old fixture text survives, and real backend content
// (live crops, live insight titles) reaches the DOM.
//
// Run:  node ai-insights-check.mjs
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
function check(label, cond, detail = '') {
  checks += 1;
  if (!cond) failures += 1;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

// Strings that only ever existed in the hardcoded FPO fixtures.
const LEGACY_FIXTURES = [
  'High export demand, 15% premium expected',
  'EU organic certification adds 30% premium',
  'Cold storage shelf life: 5 days',
  'Ethylene sensitivity in Batch-111',
  'Festive season demand',
  'Pre-monsoon supply gap',
  'Optimal cold storage conditions',
];

const store = await vite.ssrLoadModule('/src/system/store.ts');
await store.whenReady;
const sync = await vite.ssrLoadModule('/src/system/backend-sync.ts');
const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
const { AuthProvider } = await vite.ssrLoadModule('/src/system/AuthContext.tsx');

const host = document.getElementById('root');

async function login(role) {
  const res = await realFetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}@demo.com`, password: 'password123' }),
  });
  return res.json();
}

async function mountAndRead(Component, route) {
  const container = document.createElement('div');
  host.appendChild(container);
  let root;
  try {
    await act(async () => {
      root = createRoot(container);
      root.render(
        React.createElement(SystemProvider, null,
          React.createElement(AuthProvider, null,
            React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(Component))))
      );
    });
    for (let i = 0; i < 14; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    }
    return (container.textContent || '').replace(/\s+/g, ' ').trim();
  } finally {
    await act(async () => { root?.unmount(); });
    container.remove();
  }
}

// ── live insight titles the API is serving right now ────────────────────────
const fpoAuth = await login('fpo');
check('fpo login', Boolean(fpoAuth.token));

const insRes = await realFetch(`${API}/api/ai/insights`, {
  headers: { Authorization: `Bearer ${fpoAuth.token}` },
});
const insJson = await insRes.json();
const liveTitles = (Array.isArray(insJson) ? insJson : (insJson?.data ?? []))
  .map((r) => r.title).filter(Boolean);
check('backend serves live insights', liveTitles.length > 0, `${liveTitles.length} titles`);

const ROLES = [
  { role: 'fpo', route: '/fpo/ai-insights', component: () => dash.FpoPages.AiInsights, label: 'FPO' },
  { role: 'buyer', route: '/buyer/ai-insights', component: () => dash.BuyerPages.AiInsights, label: 'BUYER' },
];

for (const sc of ROLES) {
  console.log(`\n########## ${sc.label} ##########`);

  const auth = await login(sc.role);
  check(`${sc.label}: login`, Boolean(auth.token));

  localStorage.setItem('kn_token', auth.token);
  localStorage.setItem('kisanexus_token', auth.token);
  localStorage.setItem('kn_user', JSON.stringify(auth.user));
  localStorage.setItem('kisanexus_user', JSON.stringify(auth.user));
  localStorage.setItem('kn_role', sc.role);

  const result = await sync.syncNow();
  check(`${sc.label}: sync ok`, result.ok === true, `produce=${store.db.produce.length}`);

  const text = await mountAndRead(sc.component(), sc.route);

  check(`${sc.label}: page renders`, text.length > 400, `${text.length} chars`);
  check(`${sc.label}: heading present`, text.includes('AI Insights'));

  const survivors = LEGACY_FIXTURES.filter((f) => text.includes(f));
  check(`${sc.label}: no hardcoded fixture text`, survivors.length === 0,
    survivors.length ? `still present: ${survivors.slice(0, 2).join(' | ')}` : 'clean');

  // Live listings must drive the chart legend / recommended panels.
  const crops = [...new Set(store.db.produce.map((p) => p.cropName).filter(Boolean))];
  const cropHits = crops.filter((c) => text.includes(c));
  check(`${sc.label}: live crop names rendered`, cropHits.length > 0,
    cropHits.length ? `e.g. ${cropHits.slice(0, 3).join(', ')}` : 'no live crops in DOM');

  check(`${sc.label}: no error state`, !/could not load|something went wrong/i.test(text));

  if (sc.role === 'fpo') {
    const titleHits = liveTitles.filter((t) => text.includes(t));
    check(`${sc.label}: live insight titles rendered`, titleHits.length > 0,
      titleHits.length ? `e.g. ${titleHits[0]}` : `none of ${liveTitles.length} titles`);
  }
}

console.log(`\nAI_INSIGHTS checks=${checks} failures=${failures}`);
await vite.close();
process.exit(failures ? 1 : 0);
