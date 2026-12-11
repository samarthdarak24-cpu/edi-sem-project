import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PrismaClient } = require('./server/node_modules/@prisma/client');
const p = new PrismaClient();
const API = 'http://127.0.0.1:3011';
const users = await p.user.findMany({ where: { role: { in: ['FPO','BUYER','FARMER'] } }, select: { email: true, role: true } });
const out = []; let bad = 0;
for (const u of users) {
  const l = await fetch(`${API}/api/auth/login`, { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ email:u.email, password:'password123' }) }).then(r=>r.json());
  if (!l.token) { out.push({ email:u.email, role:u.role, error:'LOGIN_FAILED' }); bad++; continue; }
  const paths = u.role === 'FPO'
    ? ['/api/fpo/orders','/api/fpo/payments','/api/fpo/aggregation','/api/fpo/analytics/summary']
    : u.role === 'BUYER'
      ? ['/api/buyer/orders','/api/buyer/payments','/api/buyer/requirements','/api/buyer/analytics/summary']
      : ['/api/farmer/orders','/api/farmer/produce','/api/farmer/payments'];
  const sizes = {};
  for (const path of paths) {
    const r = await fetch(API+path, { headers:{ authorization:'Bearer '+l.token } });
    const d = await r.json().catch(()=>null);
    const body = d?.data ?? d;
    let n = Array.isArray(body) ? body.length : 0;
    if (!n && body && typeof body === 'object') for (const k of ['orders','payments','batches','requirements','produce','listings','data','inventory']) if (Array.isArray(body[k])) n = body[k].length;
    if (!n && body && typeof body === 'object') n = Object.keys(body).length;
    sizes[path] = `${r.status}:${n}`;
    if (r.status >= 400 || n === 0) bad++;
  }
  out.push({ email:u.email, role:u.role, sizes });
  console.log(u.role.padEnd(7), u.email.padEnd(32), JSON.stringify(sizes));
}
fs.writeFileSync('reports/secondary-accounts-check.json', JSON.stringify({ at:new Date().toISOString(), accounts:out.length, bad, out }, null, 2));
console.log(`\nACCOUNTS ${users.length} | ZERO/ERROR FIELDS ${bad}`);
await p.$disconnect();
