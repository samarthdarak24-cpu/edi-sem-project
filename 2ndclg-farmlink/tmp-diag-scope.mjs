// Reproduce the FPO settlements filter offline, against the REAL backend rows,
// by driving backend-sync's own mapping in the jsdom harness.
import { createServer } from 'vite';
await import('./dom-env.mjs');

// dom-env installs a fetch that always rejects so the app exercises its offline
// fallback. Point it back at the running backend for this probe.
const realFetch = globalThis.fetchReal || (await import('node:module')).createRequire
  ? null : null;
const nodeFetch = (await import('undici')).fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  return nodeFetch(url.startsWith('http') ? url : `http://localhost:3011${url}`, init);
};

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

const login = await nodeFetch('http://localhost:3011/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'sahyadri@kisanexus.com', password: 'password123' }),
});
const creds = await login.json();

globalThis.localStorage.setItem('kn_token', creds.token);
globalThis.localStorage.setItem('kisanexus_token', creds.token);
globalThis.localStorage.setItem('kn_user', JSON.stringify(creds.user));
globalThis.localStorage.setItem('kisanexus_user', JSON.stringify(creds.user));

const store = await vite.ssrLoadModule('/src/system/store.ts');
const sync = await vite.ssrLoadModule('/src/system/backend-sync.ts');
const session = await vite.ssrLoadModule('/src/system/session.ts');
const relations = await vite.ssrLoadModule('/src/system/relations.ts');

await store.whenReady;
const result = await sync.syncFromBackend();
console.log('sync result:', JSON.stringify(result));

const db = store.db;
console.log('fpo user id       :', creds.user.id);
console.log('actor fpoId       :', JSON.stringify(session.getActorIds('FPO').fpoId));
console.log('db.fpos           :', JSON.stringify(db.fpos.map((f) => ({ id: f.id, userId: f.userId, backendId: f.backendId }))));
console.log('db.fpoFarmers     :', JSON.stringify(db.fpoFarmers).slice(0, 300));
console.log('order seller keys :', [...new Set(db.orders.map((o) => `${o.sellerType}:${o.sellerId}`))].slice(0, 10));
console.log('produce fpoIds    :', [...new Set(db.produce.map((p) => p.fpoId).filter(Boolean))]);

const actor = session.getActorIds('FPO').fpoId;
const scope = relations.fpoOrderScope(actor);
console.log('>>> fpoOrderScope rows:', scope.length, '| statuses:', scope.map((o) => o.status).join(', '));
console.log('>>> open (non-terminal) :', scope.filter((o) => !['CANCELLED', 'PENDING', 'REJECTED'].includes(o.status)).length);

await vite.close();
process.exit(0);
