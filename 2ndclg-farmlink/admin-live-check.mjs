// Verifies the ADMIN dashboard screens against the REAL backend.
//
// Why this exists: dom-smoke.mjs deliberately rejects every fetch so the
// frontend fallback dispatcher gets exercised, and role-screens.mjs uses
// renderToString which never runs effects. Neither can tell whether the
// /api/admin routes actually work. This harness wires fetch to the live API
// with a real ADMIN token, then asserts the screens show DB-backed values.
//
// Requires the API to be running (default http://localhost:3011).
//   node admin-live-check.mjs
import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:3011';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@kisanexus.com';

// --- talk to the real backend ------------------------------------------------

async function login() {
  const res = await fetch(`${API_ORIGIN}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, role: 'ADMIN' }),
  });
  if (!res.ok) throw new Error(`login failed: HTTP ${res.status}`);
  const json = await res.json();
  if (!json.token) throw new Error('login returned no token');
  return json.token;
}

let token;
try {
  token = await login();
  console.log(`backend: ${API_ORIGIN}  admin token: ${token.slice(0, 12)}...\n`);
} catch (err) {
  console.error(`Could not reach the backend at ${API_ORIGIN} — start it first.`);
  console.error(`  ${err.message}`);
  process.exit(2);
}

// Point every app request at the live API and attach the admin token.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('/api')) {
    const headers = { ...(init.headers || {}), Authorization: `Bearer ${token}` };
    return realFetch(`${API_ORIGIN}${url}`, { ...init, headers });
  }
  return realFetch(input, init);
};
globalThis.localStorage.setItem('kn_token', token);
globalThis.localStorage.setItem('kisanexus_token', token);

// --- mount the screens ------------------------------------------------------

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

let failures = 0;
let checks = 0;
const broken = [];

function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) {
    failures += 1;
    broken.push(label);
  }
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const BROKEN_MARKERS = [
  'Loading...',
  'Unknown',
  'N/A',
  'undefined',
  'NaN',
  'Error loading',
  'Failed to load',
  'Backend and mock fallback unavailable',
];

const host = document.getElementById('root');

async function mount(label, element, route) {
  const container = document.createElement('div');
  host.appendChild(container);

  const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
  const { AuthProvider } = await vite.ssrLoadModule('/src/system/AuthContext.tsx');
  const root = createRoot(container);

  await act(async () => {
    root.render(
      React.createElement(
        SystemProvider,
        null,
        React.createElement(AuthProvider, null,
          React.createElement(MemoryRouter, { initialEntries: [route] }, element))
      )
    );
  });
  // Let the API round-trip settle.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 450));
  });

  const text = (container.textContent || '').replace(/\s+/g, ' ').trim();
  const hits = BROKEN_MARKERS.filter((m) => text.includes(m));
  check(label.padEnd(24), text.length >= 300 && hits.length === 0,
    `${String(text.length).padStart(5)}c${hits.length ? ` suspicious:${hits.join('|')}` : ''}`);

  if (process.env.SHOW_TEXT) console.log(`        ${text.slice(0, 320)}`);

  await act(async () => { root.unmount(); });
  container.remove();
  return text;
}

try {
  const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
  const admin = await vite.ssrLoadModule('/src/pages/Dashboards.tsx');

  console.log('--- ADMIN SCREENS (live backend) ---');
  const SCREENS = [
    ['admin', 'dashboard', admin.AdminDashboard, '/admin/dashboard'],
    ['admin', 'users', dash.AdminPages.Users, '/admin/users'],
    ['admin', 'farmers', dash.AdminPages.Farmers, '/admin/farmers'],
    ['admin', 'fpos', dash.AdminPages.Fpos, '/admin/fpos'],
    ['admin', 'buyers', dash.AdminPages.Buyers, '/admin/buyers'],
    ['admin', 'produce', dash.AdminPages.Produce, '/admin/produce'],
    ['admin', 'orders', dash.AdminPages.Orders, '/admin/orders'],
    ['admin', 'payments', dash.AdminPages.Payments, '/admin/payments'],
    ['admin', 'verification', dash.AdminPages.Verification, '/admin/verification'],
    ['admin', 'reports', dash.AdminPages.Reports, '/admin/reports'],
    ['admin', 'analytics', dash.AdminPages.Analytics, '/admin/analytics'],
    ['admin', 'schemes', dash.AdminPages.Schemes, '/admin/schemes'],
    ['admin', 'mandi', dash.AdminPages.MarketPrices, '/admin/mandi'],
    ['admin', 'blockchain', dash.AdminPages.Blockchain, '/admin/blockchain'],
  ];

  for (const [r, seg, Comp, route] of SCREENS) {
    await mount(`${r}/${seg}`, React.createElement(Comp), route);
  }
} finally {
  await vite.close();
}

console.log(`\nADMIN_LIVE checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
