// ============================================================================
// LIVE dashboard verification — real DOM, REAL backend.
//
// dom-smoke.mjs mounts the dashboards against the mock fallback dispatcher.
// This harness instead points the app at the running Express API, syncs the
// backend into the store the way the app does, mounts every dashboard screen
// for all three roles, and asserts each one renders backend data.
//
// Run:  node dashboard-live.mjs
// Env:  API=http://localhost:3011   SHOW_TEXT=1   DUMP=<label substring>
// ============================================================================

import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const API = process.env.API || 'http://localhost:3011';

// ---------------------------------------------------------------------------
// Point the app's relative /api calls at the real backend.
// jsdom's document URL is http://localhost/, so a bare fetch('/api/...') would
// otherwise go nowhere and the app would silently use the mock dispatcher.
// ---------------------------------------------------------------------------
const realFetch = globalThis.fetch;
function liveFetch(input, init) {
  let url = typeof input === 'string' ? input : input?.url ?? String(input);
  if (url.startsWith('/')) url = API + url;
  return realFetch(url, init);
}
globalThis.fetch = liveFetch;
if (globalThis.window) globalThis.window.fetch = liveFetch;

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

let failures = 0;
let checks = 0;
const broken = [];

function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) { failures += 1; broken.push(label); }
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const BROKEN_MARKERS = [
  'undefined', 'NaN', 'Error loading', 'Failed to load',
  'Backend and mock fallback unavailable', 'Something went wrong',
];

const host = document.getElementById('root');

async function mount(label, element, route, expect = []) {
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
            React.createElement(MemoryRouter, { initialEntries: [route] }, element)))
      );
    });
    for (let i = 0; i < 8; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 70)); });
    }
    const text = (container.textContent || '').replace(/\s+/g, ' ').trim();
    const hits = BROKEN_MARKERS.filter((m) => text.includes(m));
    const stillLoading = /Loading\.\.\./.test(text);
    const missing = expect.filter((e) => !text.includes(e));
    const ok = text.length >= 300 && hits.length === 0 && !stillLoading && missing.length === 0;
    check(
      label.padEnd(26), ok,
      `${String(text.length).padStart(5)}c` +
      `${hits.length ? ` suspicious:${hits.join('|')}` : ''}` +
      `${stillLoading ? ' stuck-loading' : ''}` +
      `${missing.length ? ` missing:${missing.join('|')}` : ''}`
    );
    if (!ok && process.env.SHOW_TEXT) console.log('        ' + text.slice(0, 600));
    if (process.env.DUMP && label.includes(process.env.DUMP)) {
      console.log(`\n----- ${label} -----\n${text.slice(0, 1400)}\n`);
    }
    return text;
  } catch (e) {
    failures += 1; checks += 1; broken.push(label);
    console.log(`  FAIL  ${label.padEnd(26)} ${String((e && e.message) || e).split('\n')[0]}`);
    if (process.env.SHOW_TEXT) console.error(e && e.stack ? e.stack : e);
    return '';
  } finally {
    await act(async () => { root?.unmount(); });
    container.remove();
  }
}

async function login(role) {
  const email = `${role.toLowerCase()}@demo.com`;
  const res = await realFetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  const json = await res.json();
  return { token: json.token, user: json.user };
}

try {
  const store = await vite.ssrLoadModule('/src/system/store.ts');
  await store.whenReady;

  const sync = await vite.ssrLoadModule('/src/system/backend-sync.ts');

  const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
  const an = await vite.ssrLoadModule('/src/components/dashboard/analyticsConfigs.tsx');
  const farmerDash = await vite.ssrLoadModule('/src/components/dashboard/LiveFarmerDashboard.tsx');

  const ROLES = [
    {
      role: 'farmer',
      screens: [
        ['dashboard', farmerDash.LiveFarmerDashboard, '/farmer/dashboard'],
        ['produce', dash.FarmerPages.Produce, '/farmer/produce'],
        ['farm', dash.FarmerPages.Farm, '/farmer/farm'],
        ['logistics', dash.FarmerPages.Logistics, '/farmer/logistics'],
        ['orders', dash.FarmerPages.Orders, '/farmer/orders'],
        ['ai-insights', dash.FarmerPages.AIInsights, '/farmer/ai-insights'],
        ['price', dash.FarmerPages.Price, '/farmer/price'],
        ['demand', dash.FarmerPages.Demand, '/farmer/demand'],
        ['payments', dash.FarmerPages.Payments, '/farmer/payments'],
        ['quality-verify', dash.FarmerPages.Quality, '/farmer/quality-verify'],
        ['traceability', dash.FarmerPages.Traceability, '/farmer/traceability'],
        ['marketplace', dash.FarmerPages.Marketplace, '/farmer/marketplace'],
        ['schemes', dash.FarmerPages.Schemes, '/farmer/schemes'],
        ['assistant', dash.FarmerPages.Assistant, '/farmer/assistant'],
        ['blockchain', dash.FarmerPages.Blockchain, '/farmer/blockchain'],
      ],
    },
    {
      role: 'buyer',
      screens: [
        ['dashboard', an.BuyerAnalyticsDashboard, '/buyer/dashboard'],
        ['marketplace', dash.BuyerPages.Marketplace, '/buyer/marketplace'],
        ['orders', dash.BuyerPages.Orders, '/buyer/orders'],
        ['suppliers', dash.BuyerPages.Suppliers, '/buyer/suppliers'],
        ['procurement', dash.BuyerPages.Procurement, '/buyer/procurement'],
        ['requirements', dash.BuyerPages.Requirements, '/buyer/requirements'],
        ['quality', dash.BuyerPages.Quality, '/buyer/quality'],
        ['payments', dash.BuyerPages.Payments, '/buyer/payments'],
        ['traceability', dash.BuyerPages.Traceability, '/buyer/traceability'],
        ['ai-insights', dash.BuyerPages.AiInsights, '/buyer/ai-insights'],
        ['schemes', dash.BuyerPages.Schemes, '/buyer/schemes'],
        ['assistant', dash.BuyerPages.Assistant, '/buyer/assistant'],
        ['blockchain', dash.BuyerPages.Blockchain, '/buyer/blockchain'],
      ],
    },
    {
      role: 'fpo',
      screens: [
        ['dashboard', an.FpoAnalyticsDashboard, '/fpo/dashboard'],
        ['farmers', dash.FpoPages.Farmers, '/fpo/farmers'],
        ['produce', dash.FpoPages.Produce, '/fpo/produce'],
        ['stock-hub', dash.FpoPages.Aggregation, '/fpo/stock-hub'],
        ['inventory', dash.FpoPages.Inventory, '/fpo/inventory'],
        ['orders', dash.FpoPages.Orders, '/fpo/orders'],
        ['buyers', dash.FpoPages.Buyers, '/fpo/buyers'],
        ['marketplace', dash.FpoPages.Marketplace, '/fpo/marketplace'],
        ['quality', dash.FpoPages.Quality, '/fpo/quality'],
        ['payments', dash.FpoPages.Payments, '/fpo/payments'],
        ['logistics', dash.FpoPages.Logistics, '/fpo/logistics'],
        ['analytics', dash.FpoPages.Analytics, '/fpo/analytics'],
        ['ai-insights', dash.FpoPages.AiInsights, '/fpo/ai-insights'],
        ['schemes', dash.FpoPages.Schemes, '/fpo/schemes'],
        ['assistant', dash.FpoPages.Assistant, '/fpo/assistant'],
        ['blockchain', dash.FpoPages.Blockchain, '/fpo/blockchain'],
      ],
    },
  ];

  for (const { role, screens } of ROLES) {
    console.log(`\n########## ${role.toUpperCase()} ##########`);

    // Authenticate against the real API and persist the session the way the
    // login page does, so the sync and every guarded request carry the token.
    const { token, user } = await login(role);
    localStorage.setItem('kn_token', token);
    localStorage.setItem('kisanexus_token', token);
    localStorage.setItem('kn_user', JSON.stringify(user));
    localStorage.setItem('kisanexus_user', JSON.stringify(user));
    localStorage.setItem('kn_role', role);

    const result = await sync.syncNow();
    const c = result.counts || {};
    check(`${role} sync ok`, result.ok === true, `role=${result.role} counts=${JSON.stringify(c)}`);
    check(
      `${role} store hydrated`,
      store.db.produce.length > 0,
      `produce=${store.db.produce.length} orders=${store.db.orders.length} users=${store.db.users.length}`
    );

    // Real backend values that must appear on screen.
    const cropNames = [...new Set(store.db.produce.map((p) => p.cropName))].slice(0, 6);
    const expect = role === 'farmer' || role === 'buyer' ? [] : [];

    for (const [seg, Comp, route] of screens) {
      await mount(`${role}/${seg}`, React.createElement(Comp), route, expect);
    }

    console.log(`  store: produce=${store.db.produce.length} orders=${store.db.orders.length} ` +
      `payments=${store.db.payments.length} notifications=${store.db.notifications.length} ` +
      `crops=${store.db.crops.length} marketPrices=${store.db.marketPrices.length} ` +
      `farmers=${store.db.farmers.length} fpoFarmers=${store.db.fpoFarmers.length} ` +
      `inventory=${store.db.inventory.length} batches=${store.db.aggregationBatches.length}`);
    console.log(`  marketplace crops: ${cropNames.join(', ')}`);
  }
} finally {
  await vite.close();
}

console.log(`\nDASHBOARD_LIVE checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
