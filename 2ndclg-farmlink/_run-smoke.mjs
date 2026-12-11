// Post-start smoke test: proves the live stack actually renders in a browser,
// not just that the ports answer HTTP 200.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, shot, close, BASE } from './_harness.mjs';

const page = await launch({ viewport: { width: 1440, height: 900 } });

const report = [];
const check = (label, ok, detail = '') => {
  report.push({ label, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
};

// ---------- 1. Public landing page ----------
resetDiag(page);
await goto(page, '/', { wait: 2500 });
let h = await pageHealth(page);
const pub = diag(page);
check('landing "/" renders content', h.bodyLen > 500, `bodyLen=${h.bodyLen} h1=${JSON.stringify(h.h1)}`);
check('landing "/" no page errors', pub.pageErrors.length === 0, pub.pageErrors.slice(0, 2).join(' | '));
check('landing "/" no console errors', pub.consoleErrors.length === 0, pub.consoleErrors.slice(0, 2).join(' | '));
check('landing "/" no failed API calls', pub.failedRequests.length === 0, pub.failedRequests.slice(0, 2).join(' | '));
await shot(page, '_run-landing');

// ---------- 2. Role dashboards ----------
const roles = [
  ['buyer@demo.com', '/buyer/dashboard', 'BUYER'],
  ['farmer@demo.com', '/farmer/dashboard', 'FARMER'],
  ['fpo@demo.com', '/fpo/dashboard', 'FPO'],
  ['admin@demo.com', '/admin/dashboard', 'ADMIN'],
];

for (const [email, route, role] of roles) {
  try {
    resetDiag(page);
    await loginViaApi(page, email);
    await goto(page, route, { wait: 3000 });
    const health = await pageHealth(page);
    const d = diag(page);
    check(`${role} ${route} renders`, health.bodyLen > 500, `bodyLen=${health.bodyLen} h1=${JSON.stringify(health.h1)}`);
    check(`${role} ${route} no page errors`, d.pageErrors.length === 0, d.pageErrors.slice(0, 2).join(' | '));
    check(`${role} ${route} no failed API calls`, d.failedRequests.length === 0, d.failedRequests.slice(0, 3).join(' | '));
    await shot(page, `_run-${role.toLowerCase()}`);
  } catch (e) {
    check(`${role} ${route}`, false, e.message.slice(0, 160));
  }
}

await close(page);

const failed = report.filter((r) => !r.ok);
console.log(`\n==== ${report.length - failed.length}/${report.length} checks passed ====`);
if (failed.length) {
  console.log('FAILURES:');
  for (const f of failed) console.log(` - ${f.label}: ${f.detail}`);
}
process.exit(failed.length ? 1 : 0);
