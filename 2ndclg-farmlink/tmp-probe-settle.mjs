import { createServer } from 'vite';
await import('./dom-env.mjs');

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { db, whenReady } = await vite.ssrLoadModule('/src/system/store.ts');
await whenReady;

const realised = ['DELIVERED', 'PAYMENT_RELEASED', 'COMPLETED'];
const sel = db.orders.filter((o) => realised.includes(o.status));
console.log('total orders:', db.orders.length, '| realised:', sel.length);
console.log('produce carrying fpoId:', db.produce.filter((p) => p.fpoId).length);
console.log('db.fpos ids:', db.fpos.map((f) => f.id).join(', '));
console.log('sample produce:', db.produce.slice(0, 5).map((p) => `${p.id}:fpo=${p.fpoId}`).join('  '));
console.log('sample order items:', JSON.stringify(sel[0]?.items?.[0] ?? null));

const tally = {};
for (const o of sel) {
  const item = o.items && o.items[0];
  const key = item ? (item.produceId || item.listingId) : '(none)';
  const p = db.produce.find((x) => x.id === key);
  const label = `seller=${o.sellerId} type=${o.sellerType} listingFpo=${p ? String(p.fpoId) : 'MISS'}`;
  tally[label] = (tally[label] || 0) + 1;
}
console.log(JSON.stringify(tally, null, 2));
await vite.close();
process.exit(0);
