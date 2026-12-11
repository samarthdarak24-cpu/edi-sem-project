// Print details items for chosen Lighthouse audits.
// Usage: node reports/lighthouse/audit-detail.mjs <report.json> audit1 audit2 ...
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [file, ...ids] = process.argv.slice(2);
const report = JSON.parse(readFileSync(resolve(file), 'utf8'));
for (const id of ids) {
  const a = report.audits[id];
  console.log(`\n=== ${id}: ${a?.title} ===`);
  const items = a?.details?.items ?? [];
  for (const item of items.slice(0, 12)) {
    console.log(JSON.stringify(item).slice(0, 1200));
  }
}
