// Sum gzip bytes of every .js module referenced by dist/index.html.
// Usage: node reports/lighthouse/measure-first-load.mjs [distDir]
import { readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');

const refs = new Set();
for (const match of html.matchAll(/(?:src|href)="\/?([^"]+\.js)"/g)) {
  refs.add(match[1].replace(/^\//, ''));
}

const rows = [];
let total = 0;
for (const ref of [...refs].sort()) {
  const file = join(dist, ref);
  if (!existsSync(file)) {
    console.warn(`MISSING: ${ref}`);
    continue;
  }
  const bytes = gzipSync(readFileSync(file), { level: 9 }).length;
  total += bytes;
  rows.push({ ref, gzip: bytes });
}

console.log('First-load JS referenced by dist/index.html (gzip, level 9):');
for (const row of rows) console.log(`  ${String(row.gzip).padStart(7)}  ${row.ref}`);
console.log(`  ${'-------'}`);
console.log(`  ${String(total).padStart(7)}  TOTAL  (target < 150000)`);
process.exitCode = total < 150000 ? 0 : 1;
