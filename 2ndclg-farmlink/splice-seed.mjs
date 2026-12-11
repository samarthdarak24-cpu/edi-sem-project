import fs from 'node:fs';

const storePath = 'src/system/store.ts';
const src = fs.readFileSync(storePath, 'utf8');
const fragment = fs.readFileSync('seed-fragment.ts', 'utf8').replace(/\r\n/g, '\n');

const startMarker = 'async function seed() {';
const endMarker = 'export const DEMO_USERS';

const start = src.indexOf(startMarker);
const end = src.indexOf(endMarker);
if (start === -1 || end === -1) {
  console.error(`markers not found: start=${start} end=${end}`);
  process.exit(1);
}

const out = src.slice(0, start) + fragment + src.slice(end);
fs.writeFileSync(storePath, out, 'utf8');
console.log(`spliced: removed ${end - start} chars, inserted ${fragment.length} chars`);
