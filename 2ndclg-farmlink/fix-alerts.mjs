// One-off migration: replace raw alert()/window.confirm()-style stubs in the
// FPO/Buyer portal components with the shared toast() system (see ui.tsx).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'C:/Users/darak/Downloads/farmlink/src/components/dashboard';
const FILES = [
  'BuyerPayments.tsx',
  'BuyerMarketplace.tsx',
  'FpoDashboard.tsx',
  'FpoPayments.tsx',
  'FpoQuality.tsx',
  'FpoFarmers.tsx',
  'FpoInventory.tsx',
  'BuyerSuppliers.tsx',
  'BuyerTraceability.tsx',
  'BuyerAiInsights.tsx',
];

const ERROR_RE = /Failed to release escrow|Failed to raise dispute|Payment record not found|not found|could not|Unable to|error/i;

for (const f of FILES) {
  const p = join(DIR, f);
  let s = readFileSync(p, 'utf8');

  // 1) ensure import
  if (!/from '\.\/ui'/.test(s)) {
    s = s.replace(/(import .*?from 'react';?\n)/, `$1import { toast } from './ui';\n`);
  }
  if (!/import \{ toast \}/.test(s)) {
    console.log('WARN: toast import not added for', f);
  }

  // 2) alert( -> toast.success(
  s = s.replace(/alert\(/g, 'toast.success(');

  // 3) flip genuinely-error messages back to toast.error(
  s = s.replace(/toast\.success\(\s*(['"`])([\s\S]*?)\1\s*\)/g, (full, q, inner) => {
    if (ERROR_RE.test(inner)) return `toast.error(${q}${inner}${q})`;
    return full;
  });

  writeFileSync(p, s);
  const remaining = (s.match(/alert\(/g) || []).length;
  console.log(`processed ${f} — remaining alert(): ${remaining}`);
}
console.log('done');
