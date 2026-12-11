// Print score / failing-audit summary for a Lighthouse JSON report.
// Usage: node reports/lighthouse/summary.mjs reports/lighthouse/home-mobile.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const report = JSON.parse(readFileSync(resolve(process.argv[2]), 'utf8'));
console.log('URL:', report.finalDisplayedUrl ?? report.requestedUrl);
console.log('Lighthouse version:', report.lighthouseVersion);
console.log('Categories:', Object.entries(report.categories).map(([k, v]) => `${k}=${Math.round(v.score * 100)}`).join(' '));
for (const key of ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index']) {
  const a = report.audits[key];
  if (a) console.log(`  ${key}: ${a.displayValue} (score ${a.score})`);
}
console.log('\nFailing audits (score < 1, weighted or not):');
for (const [key, a] of Object.entries(report.audits)) {
  if (a.scoreDisplayMode !== 'binary' && a.scoreDisplayMode !== 'numeric') continue;
  if (a.score === null || a.score >= 1) continue;
  if (!['performance', 'accessibility', 'best-practices'].some((c) => report.categories[c]?.auditRefs.some((r) => r.id === key))) continue;
  console.log(`  [${a.scoreDisplayMode}] ${key}: ${a.title} — score ${a.score}${a.displayValue ? ` (${a.displayValue})` : ''}`);
}
