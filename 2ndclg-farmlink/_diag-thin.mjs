// Targeted diagnostic for the pages flagged as THIN in the route sweep.
import { launch, loginViaApi, diag, pageHealth, close, BASE } from './_harness.mjs';

const TARGETS = [
  ['farmer@demo.com', '/farmer/produce'],
  ['farmer@demo.com', '/farmer/payments'],
  ['fpo@demo.com', '/fpo/orders'],
  ['buyer@demo.com', '/buyer/traceability'],
  ['admin@demo.com', '/admin/produce'],
  ['admin@demo.com', '/admin/verification'],
  ['admin@demo.com', '/admin/reports'],
];

for (const [email, route] of TARGETS) {
  const page = await launch();
  await loginViaApi(page, email);
  await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(4000);
  const health = await pageHealth(page);
  const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 700));
  const d = diag(page);
  console.log(`\n===== ${route} (${email}) =====`);
  console.log('health:', JSON.stringify(health));
  console.log('text  :', text);
  if (d.consoleErrors.length) console.log('console:', d.consoleErrors.slice(0, 4));
  if (d.pageErrors.length) console.log('pageErr:', d.pageErrors.slice(0, 4));
  if (d.badResponses.length) console.log('http  :', d.badResponses.slice(0, 8));
  await close(page);
}
