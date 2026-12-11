// Renders every routed screen for every role against the seeded store.
//
// The existing ssr-smoke only covered the buyer + FPO dashboards. This covers
// the whole router surface (farmer / fpo / buyer / admin) and, more importantly,
// flags screens that render but are DATA-BROKEN — showing "Unknown", "N/A",
// empty tables or zeroed stats even though the seed has records behind them.
import './harness-env.mjs';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

let failures = 0;
let checks = 0;
function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

// Text that means "this screen rendered but is not actually showing data".
const BROKEN_MARKERS = [
  'Unknown', 'unknown farmer', 'N/A', 'undefined', 'NaN',
  'Error loading', 'Failed to load', 'Backend and mock fallback unavailable',
];

async function renderScreen(label, element, route) {
  try {
    const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
    const html = renderToString(
      React.createElement(SystemProvider, null,
        React.createElement(MemoryRouter, { initialEntries: [route] }, element))
    );
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const hits = BROKEN_MARKERS.filter((m) => text.includes(m));
    const ok = text.length >= 300 && hits.length === 0;
    check(label.padEnd(30), ok, `${String(text.length).padStart(5)}c${hits.length ? ` suspicious:${hits.join('|')}` : ''}`);
    if (!ok && process.env.SHOW_TEXT) {
      console.log('        ' + text.slice(0, 600));
    }
    return text;
  } catch (e) {
    failures += 1; checks += 1;
    console.log(`  FAIL  ${label.padEnd(30)} ${String(e && e.message || e).split('\n')[0]}`);
    if (process.env.SHOW_TEXT) console.error(e && e.stack ? e.stack : e);
    return '';
  }
}

try {
  const store = await vite.ssrLoadModule('/src/system/store.ts');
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
    ['farmer', 'demand', dash.FarmerPages.Demand, '/farmer/demand'],
    ['farmer', 'price', dash.FarmerPages.Price, '/farmer/price'],
    ['farmer', 'quality-verify', dash.FarmerPages.Quality, '/farmer/quality-verify'],
    ['farmer', 'traceability', dash.FarmerPages.Traceability, '/farmer/traceability'],
    ['farmer', 'payments', dash.FarmerPages.Payments, '/farmer/payments'],
    ['farmer', 'schemes', dash.FarmerPages.Schemes, '/farmer/schemes'],
    ['farmer', 'assistant', dash.FarmerPages.Assistant, '/farmer/assistant'],
    ['farmer', 'settings', dash.FarmerPages.Settings, '/farmer/settings'],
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

    ['admin', 'dashboard', dashboards.AdminDashboard, '/admin/dashboard'],
    ['admin', 'users', dash.AdminPages.Users, '/admin/users'],
    ['admin', 'farmers', dash.AdminPages.Farmers, '/admin/farmers'],
    ['admin', 'fpos', dash.AdminPages.Fpos, '/admin/fpos'],
    ['admin', 'buyers', dash.AdminPages.Buyers, '/admin/buyers'],
    ['admin', 'produce', dash.AdminPages.Produce, '/admin/produce'],
    ['admin', 'orders', dash.AdminPages.Orders, '/admin/orders'],
    ['admin', 'payments', dash.AdminPages.Payments, '/admin/payments'],
    ['admin', 'verification', dash.AdminPages.Verification, '/admin/verification'],
    ['admin', 'reports', dash.AdminPages.Reports, '/admin/reports'],
    ['admin', 'schemes', dash.AdminPages.Schemes, '/admin/schemes'],
    ['admin', 'analytics', dash.AdminPages.Analytics, '/admin/analytics'],
    ['admin', 'mandi', dash.AdminPages.MarketPrices, '/admin/mandi'],
    ['admin', 'blockchain', dash.AdminPages.Blockchain, '/admin/blockchain'],
  ];

  let role = '';
  for (const [r, seg, Comp, route] of SCREENS) {
    if (r !== role) { role = r; console.log(`\n--- ${r.toUpperCase()} SCREENS ---`); }
    await renderScreen(`${r}/${seg}`, React.createElement(Comp), route);
  }
} finally {
  await vite.close();
}

console.log(`\nSCREENS checks=${checks} failures=${failures}`);
process.exit(failures ? 1 : 0);
