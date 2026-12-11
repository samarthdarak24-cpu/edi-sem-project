// Mounts every routed screen in a real DOM, lets effects settle, and asserts
// the screen actually shows the seeded data for the role being viewed.
import './dom-env.mjs';
localStorage.setItem('kisanexus_mode', 'demo');
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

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
  'Unknown', 'N/A', 'undefined', 'NaN', 'Error loading', 'Failed to load',
  'Backend and mock fallback unavailable', 'Something went wrong',
];

const host = document.getElementById('root');

async function mount(label, element, route) {
  const container = document.createElement('div');
  host.appendChild(container);
  let root;
  try {
    const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
    // Pages read useAuth(); without AuthProvider every mount throws
    // "useAuth must be used within AuthProvider" and reports as a broken screen.
    const { AuthProvider } = await vite.ssrLoadModule('/src/system/AuthContext.tsx');
    await act(async () => {
      root = createRoot(container);
      root.render(
        React.createElement(SystemProvider, null,
          React.createElement(AuthProvider, null,
            React.createElement(MemoryRouter, { initialEntries: [route] }, element)))
      );
    });
    // let effect-driven loads (http fallback dispatcher, mock latency) settle
    for (let i = 0; i < 6; i += 1) {
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    }
    const text = (container.textContent || '').replace(/\s+/g, ' ').trim();
    const hits = BROKEN_MARKERS.filter((m) => text.includes(m));
    const stillLoading = /Loading\.\.\./.test(text);
    const ok = text.length >= 300 && hits.length === 0 && !stillLoading;
    check(label.padEnd(28), ok, `${String(text.length).padStart(5)}c${hits.length ? ` suspicious:${hits.join('|')}` : ''}${stillLoading ? ' stuck-loading' : ''}`);
    if (!ok && process.env.SHOW_TEXT) console.log('        ' + text.slice(0, 500));
    // DUMP=<label substring> prints the rendered text of any screen, so thin
    // renders can be inspected for real data rather than just "not crashed".
    if (process.env.DUMP && label.includes(process.env.DUMP)) {
      console.log(`\n----- ${label} -----\n${text.slice(0, 1600)}\n`);
    }
    return text;
  } catch (e) {
    failures += 1; checks += 1; broken.push(label);
    console.log(`  FAIL  ${label.padEnd(28)} ${String(e && e.message || e).split('\n')[0]}`);
    if (process.env.SHOW_TEXT) console.error(e && e.stack ? e.stack : e);
    return '';
  } finally {
    await act(async () => { root?.unmount(); });
    container.remove();
  }
}

try {
  const store = await vite.ssrLoadModule('/src/system/store.ts');
  // The store opens IndexedDB lazily; make sure it is hydrated first.
  await store.whenReady;
  console.log(`store: users=${store.db.users.length} produce=${store.db.produce.length} orders=${store.db.orders.length} inventory=${store.db.inventory.length} requirements=${store.db.requirements.length}`);

  const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
  const an = await vite.ssrLoadModule('/src/components/dashboard/analyticsConfigs.tsx');
  const farmerDash = await vite.ssrLoadModule('/src/components/dashboard/LiveFarmerDashboard.tsx');
  const dashboards = await vite.ssrLoadModule('/src/pages/Dashboards.tsx');

  const SCREENS = [
    ['farmer', 'dashboard', farmerDash.LiveFarmerDashboard, '/farmer/dashboard'],
    ['farmer', 'marketplace', dash.FarmerPages.Marketplace, '/farmer/marketplace'],
    ['farmer', 'farm', dash.FarmerPages.Farm, '/farmer/farm'],
    ['farmer', 'produce', dash.FarmerPages.Produce, '/farmer/produce'],
    ['farmer', 'orders', dash.FarmerPages.Orders, '/farmer/orders'],
    ['farmer', 'ai-insights', dash.FarmerPages.AIInsights, '/farmer/ai-insights'],
    ['farmer', 'price', dash.FarmerPages.Price, '/farmer/price'],
    ['farmer', 'quality-verify', dash.FarmerPages.Quality, '/farmer/quality-verify'],
    ['farmer', 'traceability', dash.FarmerPages.Traceability, '/farmer/traceability'],
    ['farmer', 'payments', dash.FarmerPages.Payments, '/farmer/payments'],
    ['farmer', 'schemes', dash.FarmerPages.Schemes, '/farmer/schemes'],
    ['farmer', 'assistant', dash.FarmerPages.Assistant, '/farmer/assistant'],
    ['farmer', 'blockchain', dash.FarmerPages.Blockchain, '/farmer/blockchain'],

    ['fpo', 'dashboard', an.FpoAnalyticsDashboard, '/fpo/dashboard'],
    ['fpo', 'farmers', dash.FpoPages.Farmers, '/fpo/farmers'],
    ['fpo', 'produce', dash.FpoPages.Produce, '/fpo/produce'],
    ['fpo', 'stock-hub', dash.FpoPages.Aggregation, '/fpo/stock-hub'],
    ['fpo', 'inventory', dash.FpoPages.Inventory, '/fpo/inventory'],
    ['fpo', 'orders', dash.FpoPages.Orders, '/fpo/orders'],
    ['fpo', 'buyers', dash.FpoPages.Buyers, '/fpo/buyers'],
    ['fpo', 'marketplace', dash.FpoPages.Marketplace, '/fpo/marketplace'],
    ['fpo', 'quality', dash.FpoPages.Quality, '/fpo/quality'],
    ['fpo', 'payments', dash.FpoPages.Payments, '/fpo/payments'],
    ['fpo', 'logistics', dash.FpoPages.Logistics, '/fpo/logistics'],
    ['fpo', 'analytics', dash.FpoPages.Analytics, '/fpo/analytics'],
    ['fpo', 'ai-insights', dash.FpoPages.AiInsights, '/fpo/ai-insights'],
    ['fpo', 'schemes', dash.FpoPages.Schemes, '/fpo/schemes'],
    ['fpo', 'assistant', dash.FpoPages.Assistant, '/fpo/assistant'],
    ['fpo', 'blockchain', dash.FpoPages.Blockchain, '/fpo/blockchain'],

    ['buyer', 'dashboard', an.BuyerAnalyticsDashboard, '/buyer/dashboard'],
    ['buyer', 'marketplace', dash.BuyerPages.Marketplace, '/buyer/marketplace'],
    ['buyer', 'orders', dash.BuyerPages.Orders, '/buyer/orders'],
    ['buyer', 'suppliers', dash.BuyerPages.Suppliers, '/buyer/suppliers'],
    ['buyer', 'procurement', dash.BuyerPages.Procurement, '/buyer/procurement'],
    ['buyer', 'requirements', dash.BuyerPages.Requirements, '/buyer/requirements'],
    ['buyer', 'quality', dash.BuyerPages.Quality, '/buyer/quality'],
    ['buyer', 'payments', dash.BuyerPages.Payments, '/buyer/payments'],
    ['buyer', 'traceability', dash.BuyerPages.Traceability, '/buyer/traceability'],
    ['buyer', 'ai-insights', dash.BuyerPages.AiInsights, '/buyer/ai-insights'],
    ['buyer', 'schemes', dash.BuyerPages.Schemes, '/buyer/schemes'],
    ['buyer', 'assistant', dash.BuyerPages.Assistant, '/buyer/assistant'],
    ['buyer', 'blockchain', dash.BuyerPages.Blockchain, '/buyer/blockchain'],
  ];

  let role = '';
  for (const [r, seg, Comp, route] of SCREENS) {
    if (r !== role) { role = r; console.log(`\n--- ${r.toUpperCase()} SCREENS ---`); }
    await mount(`${r}/${seg}`, React.createElement(Comp), route);
  }
} finally {
  await vite.close();
}

console.log(`\nDOM_SMOKE checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
