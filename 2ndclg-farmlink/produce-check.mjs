// Diagnoses the farmer "Produce" screen against the REAL backend.
//
// The browser reaches the API through the Vite dev proxy (`/api` -> :3001), so
// this harness installs a fetch shim that rewrites the same relative paths and
// then runs the real store + backend-sync + ProducePage exactly as the app does.
import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:3011';

// ---- fetch shim: stand in for the Vite `/api` proxy -------------------------
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url.startsWith('/api')) return realFetch(API_ORIGIN + url, init);
  return realFetch(input, init);
};

const email = process.env.EMAIL || 'farmer@demo.com';

// ---- 1. log in like CompleteLoginPage does ----------------------------------
const loginRes = await realFetch(`${API_ORIGIN}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: 'demo123', role: 'FARMER' }),
}).then((r) => r.json());

const token = loginRes.token;
const user = loginRes.user;
console.log(`login: ${user.email} (${user.id}) role=${user.role} token=${token ? 'yes' : 'no'}`);

localStorage.setItem('kn_user', JSON.stringify(user));
localStorage.setItem('kn_role', 'farmer');
localStorage.setItem('kisanexus_token', token);
localStorage.setItem('kisanexus_user', JSON.stringify(user));
localStorage.setItem('kn_token', token);

// ---- 2. store + backend sync ------------------------------------------------
const vite = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'error',
});
const store = await vite.ssrLoadModule('/src/system/store.ts');
await store.whenReady;

const { syncOnce } = await vite.ssrLoadModule('/src/system/backend-sync.ts');
const result = await syncOnce();
console.log('sync:', JSON.stringify({ ok: result.ok, role: result.role, counts: result.counts, errors: result.errors }));

const session = await vite.ssrLoadModule('/src/system/session.ts');
const actor = session.getActorIds('FARMER');
console.log('actor:', JSON.stringify({ userId: actor.userId, farmerId: actor.farmerId, name: actor.name }));

console.log('db.farmers:', store.db.farmers.map((f) => `${f.id}<-${f.userId}`).join(', ').slice(0, 400));
console.log(`db.produce=${store.db.produce.length}`);
console.log('produce owners:', [...new Set(store.db.produce.map((p) => p.farmerId))].join(', '));
console.log(`produce rows owned by actor: ${store.db.produce.filter((p) => p.farmerId === actor.farmerId).length}`);

// ---- 3. mount the screen ----------------------------------------------------
const mod = await vite.ssrLoadModule('/src/components/dashboard/ProducePage.tsx');
const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');

const host = document.getElementById('root');
const container = document.createElement('div');
host.appendChild(container);
let root;
await act(async () => {
  root = createRoot(container);
  root.render(
    React.createElement(SystemProvider, null,
      React.createElement(MemoryRouter, { initialEntries: ['/farmer/produce'] },
        React.createElement(mod.ProducePage)))
  );
});
for (let i = 0; i < 8; i += 1) {
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
}

const text = () => (container.textContent || '').replace(/\s+/g, ' ').trim();
console.log('\n----- rendered -----\n' + text().slice(0, 900) + '\n');

// ---- 4. click "Add Produce" and see whether a form handler exists -----------
const buttons = [...container.querySelectorAll('button')];
const addBtn = buttons.find((b) => /Add Produce/.test(b.textContent || ''));
console.log(`"Add Produce" button found on screen: ${Boolean(addBtn)}`);
