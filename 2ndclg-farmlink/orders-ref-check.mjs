// ============================================================================
// Order-reference regression check.
//
// The backend generates a human-readable orderNumber (KNX-…) per order. It is
// fetched and mapped into the store by backend-sync, but each dashboard builds
// its own view-model — so it is easy to drop the field and silently fall back
// to rendering the raw cuid. This mounts the Orders screen for all three roles
// against the live backend and asserts a real backend reference reaches the DOM.
//
// Run:  node orders-ref-check.mjs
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

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

let checks = 0;
let failures = 0;
function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

async function login(role) {
  const res = await realFetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role.toLowerCase()}@demo.com`, password: 'password123' }),
  });
  const json = await res.json();
  return { token: json.token, user: json.user };
}

const store = await vite.ssrLoadModule('/src/system/store.ts');
await store.whenReady;
const sync = await vite.ssrLoadModule('/src/system/backend-sync.ts');
const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');

const host = document.getElementById('root');

async function mountOrders(Component, route) {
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

const ROLES = [
  { role: 'farmer', route: '/farmer/orders', get: () => dash.FarmerPages.Orders },
  { role: 'buyer', route: '/buyer/orders', get: () => dash.BuyerPages.Orders },
  { role: 'fpo', route: '/fpo/orders', get: () => dash.FpoPages.Orders },
];

for (const { role, route, get } of ROLES) {
  console.log(`\n########## ${role.toUpperCase()} ##########`);

  const { token, user } = await login(role);
  localStorage.setItem('kn_token', token);
  localStorage.setItem('kisanexus_token', token);
  localStorage.setItem('kn_user', JSON.stringify(user));
  localStorage.setItem('kisanexus_user', JSON.stringify(user));
  localStorage.setItem('kn_role', role);

  const result = await sync.syncNow();
  check(`${role} sync ok`, result.ok === true, `orders=${store.db.orders.length}`);

  const text = await mountOrders(get(), route);

  // The backend reference must survive the store bridge AND the page view-model.
  // Match the two live formats exactly (KNX-OFR-294171 / KNX-286406-XWQF) — a
  // looser pattern would swallow the status text rendered right after the ref.
  const LIVE_REF = /KNX-(?:OFR-\d{5,}|\d{5,}-[A-Z0-9]{4})/g;
  const anyRefs = text.match(/KNX-[A-Z0-9-]+/g) || [];
  const liveRefs = text.match(LIVE_REF) || [];

  check(`${role}/orders renders backend order refs`, anyRefs.length > 0,
    anyRefs.length ? `${anyRefs.length} refs` : 'no KNX- ref found');

  // Guard against a false pass: the seeded demo fixtures also use KNX- ids, so
  // require refs in the live orderNumber format.
  check(`${role}/orders refs come from live orders`, liveRefs.length > 0,
    liveRefs.length ? `${liveRefs.length} live refs, e.g. ${liveRefs[0]}` : `refs=${anyRefs.slice(0, 4).join(', ')}`);

  check(`${role}/orders not an empty state`, !/No orders/i.test(text),
    text.length > 400 ? `${text.length} chars` : `only ${text.length} chars`);
}

console.log(`\nORDERS_REF checks=${checks} failures=${failures}`);
await vite.close();
process.exit(failures ? 1 : 0);
