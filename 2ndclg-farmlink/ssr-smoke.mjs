import './harness-env.mjs';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
let failures = 0;
const results = [];

async function renderCase(label, modPath, exportName = 'default', route = '/buyer/dashboard') {
  try {
    const mod = await vite.ssrLoadModule(modPath);
    const Comp = mod[exportName] || mod.default;
    const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
    const html = renderToString(
      React.createElement(SystemProvider, null,
        React.createElement(MemoryRouter, { initialEntries: [route] },
          React.createElement(Comp)))
    );
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const ok = text.length >= 120;
    if (!ok) failures++;
    results.push({ label, ok, html: html.length, text: text.length });
    console.log(`  ${ok ? 'OK  ' : 'THIN'}  ${label.padEnd(22)} html=${String(html.length).padStart(7)}b  text=${String(text.length).padStart(5)}c`);
    if (process.env.SMOKE_DUMP && process.env.SMOKE_DUMP.split(',').includes(label)) {
      console.log('        ---- full text ----');
      console.log(text.replace(/(.{150}\s)/g, '$1\n        '));
    } else if (!ok) {
      console.log('        head: ' + text.slice(0, 200));
    }
    return text;
  } catch (e) {
    failures++;
    results.push({ label, ok: false, error: true });
    console.log(`  FAIL  ${label.padEnd(22)} ${String(e && e.message || e).split('\n')[0]}`);
    if (process.env.SMOKE_TRACE) console.error(e && e.stack ? e.stack : e);
    return '';
  }
}

try {
  const store = await vite.ssrLoadModule('/src/system/store.ts');
  await store.whenReady;
  console.log(`store hydrated: users=${store.db.users.length} produce=${store.db.produce.length} orders=${store.db.orders.length} payments=${store.db.payments.length} quality=${store.db.quality.length} requirements=${store.db.requirements.length} trace=${store.db.traceBatches.length} prices=${store.db.marketPrices.length}`);
  if (!store.db.orders.length) { console.log('!! store.seed() did not run'); failures++; }
  if (!store.db.requirements.length) { console.log('!! requirements seed did not run'); failures++; }

  console.log('\n--- BUYER SCREENS ---');
  await renderCase('BuyerDashboard', '/src/components/dashboard/BuyerDashboard.tsx', 'default', '/buyer/dashboard');
  await renderCase('BuyerOrders', '/src/components/dashboard/BuyerOrders.tsx', 'default', '/buyer/orders');
  await renderCase('BuyerPayments', '/src/components/dashboard/BuyerPayments.tsx', 'default', '/buyer/payments');
  await renderCase('BuyerQuality', '/src/components/dashboard/BuyerQuality.tsx', 'default', '/buyer/quality');
  await renderCase('BuyerSuppliers', '/src/components/dashboard/BuyerSuppliers.tsx', 'default', '/buyer/suppliers');
  await renderCase('BuyerTraceability', '/src/components/dashboard/BuyerTraceability.tsx', 'default', '/buyer/traceability');
  await renderCase('BuyerRequirements', '/src/components/dashboard/BuyerRequirements.tsx', 'default', '/buyer/requirements');
  await renderCase('BuyerAiInsights', '/src/components/dashboard/BuyerAiInsights.tsx', 'default', '/buyer/ai-insights');
  await renderCase('BuyerMarketplace', '/src/pages/DashboardPages.tsx', 'BuyerMarketplacePage', '/buyer/marketplace');

  console.log('\n--- FPO SCREENS ---');
  await renderCase('FpoDashboard', '/src/components/dashboard/FpoDashboard.tsx', 'default', '/fpo/dashboard');
  await renderCase('FpoOrdersPage', '/src/pages/DashboardPages.tsx', 'FpoOrdersPage', '/fpo/orders');
  await renderCase('FpoInventory', '/src/components/dashboard/FpoInventory.tsx', 'default', '/fpo/inventory');
  await renderCase('FpoPayments', '/src/components/dashboard/FpoPayments.tsx', 'default', '/fpo/payments');
  await renderCase('FpoQuality', '/src/components/dashboard/FpoQuality.tsx', 'default', '/fpo/quality');
  await renderCase('FpoFarmers', '/src/components/dashboard/FpoFarmers.tsx', 'default', '/fpo/farmers');
  await renderCase('FpoMarketplace', '/src/components/dashboard/FpoMarketplace.tsx', 'default', '/fpo/marketplace');
  await renderCase('FpoAiInsights', '/src/components/dashboard/FpoAiInsights.tsx', 'default', '/fpo/ai-insights');
} finally {
  await vite.close();
}

console.log(`\nSMOKE_RESULT total=${results.length} failures=${failures}`);
process.exit(failures ? 1 : 0);
