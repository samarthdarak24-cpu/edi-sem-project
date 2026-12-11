// Temporary probe: which of the newly-wired surfaces render rows offline?
import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const host = document.getElementById('root');
const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
await (await vite.ssrLoadModule('/src/system/store.ts')).whenReady;

async function mount(el, route) {
  const container = document.createElement('div');
  host.appendChild(container);
  let root;
  await act(async () => {
    root = createRoot(container);
    root.render(React.createElement(SystemProvider, null, React.createElement(MemoryRouter, { initialEntries: [route] }, el)));
  });
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  }
  return { container, root };
}

const targets = [
  ['AdminUsers', dash.AdminPages.Users, 'admin-users'],
  ['AdminFarmers', dash.AdminPages.Farmers, 'admin-farmers'],
  ['AdminOrders', dash.AdminPages.Orders, 'admin-orders'],
  ['AdminPayments', dash.AdminPages.Payments, 'admin-payments'],
  ['AdminFpos', dash.AdminPages.Fpos, 'admin-fpos'],
  ['AdminBuyers', dash.AdminPages.Buyers, 'admin-buyers'],
  ['FpoSettlements', dash.FpoPages.Settlements, 'settlements'],
  ['FpoBuyers', dash.FpoPages.Buyers, 'fpo-buyers'],
  ['FpoProcurement', dash.FpoPages.Procurement, 'fpo-procurement'],
  ['FpoLogistics', dash.FpoPages.Logistics, 'fpo-logistics'],
  ['BuyerMarketPrices', dash.BuyerPages.MarketPrices, 'market-prices'],
];

for (const [name, el, prefix] of targets) {
  const m = await mount(React.createElement(el), '/x');
  const rows = m.container.querySelectorAll(`[data-testid="${prefix}-row"], [data-testid="${prefix}-card"]`).length;
  const hasCa = !!m.container.querySelector(`[data-testid="${prefix}-check-all"]`);
  const txt = (m.container.textContent || '').replace(/\s+/g, ' ').trim();
  console.log(`${name.padEnd(20)} rows=${String(rows).padStart(3)} checkAll=${hasCa} text=${txt.slice(0, 80)}`);
}

await vite.close();
process.exit(0);
