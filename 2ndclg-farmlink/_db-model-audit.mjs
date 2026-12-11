// Enumerate every Prisma model and report row counts (seed completeness check).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PrismaClient } = require('./server/node_modules/@prisma/client');
const prisma = new PrismaClient();

const out = { at: new Date().toISOString(), models: {}, empty: [], errors: [] };
for (const [key, value] of Object.entries(prisma)) {
  if (key.startsWith('$') || key.startsWith('_') || typeof value?.count !== 'function') continue;
  try {
    const n = await value.count();
    out.models[key] = n;
    if (n === 0) out.empty.push(key);
  } catch (e) { out.errors.push(`${key}: ${String(e.message).slice(0, 120)}`); }
}
out.total = Object.keys(out.models).length;
out.populated = out.total - out.empty.length;
fs.writeFileSync('reports/db-model-audit.json', JSON.stringify(out, null, 2));
console.log(`MODELS ${out.total} | POPULATED ${out.populated} | EMPTY ${out.empty.length}`);
if (out.empty.length) console.log('EMPTY:', out.empty.join(', '));
if (out.errors.length) console.log('ERRORS:', out.errors.join(' | '));
await prisma.$disconnect();
