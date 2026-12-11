import fs from 'node:fs';
const layout = fs.readFileSync('src/components/dashboard/DashboardLayout.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');

const nav = [...layout.matchAll(/to:\s*'\/(\w+)\/([^']+)'/g)].map((m) => ({ role: m[1], seg: m[2] }));

const subBlock = app.slice(app.indexOf('const subRoutes'), app.indexOf('const ForgotPassword'));
const sub = {};
for (const m of subBlock.matchAll(/^\s{2}(\w+):\s*\[([\s\S]*?)^\s{2}\],/gm)) {
  sub[m[1]] = [...m[2].matchAll(/seg:\s*'([^']+)'/g)].map((x) => x[1]);
}

const rmBlock = app.slice(app.indexOf('const routeMap'), app.indexOf('const placeholderRoutes'));
const rm = {};
for (const m of rmBlock.matchAll(/^\s{4}(\w+):\s*\{([\s\S]*?)^\s{4}\},/gm)) {
  rm[m[1]] = [...m[2].matchAll(/'?([\w-]+)'?:\s*</g)].map((x) => x[1]);
}

// Routes declared as explicit <Route path="/role/seg" element={...} /> rather
// than generated from subRoutes (the per-role dashboards).
const explicit = new Set(
  [...app.matchAll(/<Route\s+path="\/(\w+)\/([^"]+)"\s+element=/g)].map((m) => `${m[1]}/${m[2]}`)
);

let bad = 0;
console.log('--- sidebar link -> route ---');
for (const { role, seg } of nav) {
  if (explicit.has(`${role}/${seg}`)) continue;
  const inSub = sub[role]?.includes(seg);
  const inMap = rm[role]?.includes(seg);
  if (!inSub || !inMap) { bad++; console.log(`  MISSING /${role}/${seg}  subRoutes=${!!inSub} routeMap=${!!inMap}`); }
}
console.log(bad === 0 ? `  all ${nav.length} sidebar links resolve` : `  ${bad} broken`);

console.log('--- routeMap entries with no subRoutes segment (dead config) ---');
for (const role of Object.keys(rm)) {
  for (const seg of rm[role]) if (!sub[role]?.includes(seg)) { bad++; console.log(`  DEAD  ${role}.${seg}`); }
}
console.log('--- subRoutes segments with no routeMap entry (render Placeholder) ---');
for (const role of Object.keys(sub)) {
  for (const seg of sub[role]) if (!rm[role]?.includes(seg)) console.log(`  STUB  ${role}.${seg}`);
}
console.log(bad === 0 ? 'ROUTECHECK OK' : `ROUTECHECK FAIL (${bad})`);
process.exit(bad ? 1 : 0);
