import { launch, goto, diag, resetDiag, loginViaApi, shot, close } from './_harness.mjs';

const page = await launch({ viewport: { width: 1440, height: 900 } });

const cases = [
  ['farmer@demo.com', '/farmer/dashboard', 'farmer'],
  ['fpo@demo.com', '/fpo/dashboard', 'fpo'],
  ['buyer@demo.com', '/buyer/dashboard', 'buyer'],
  ['admin@demo.com', '/admin/dashboard', 'admin'],
];

for (const [email, route, name] of cases) {
  const a = await loginViaApi(page, email);
  resetDiag(page);
  await goto(page, route, { wait: 3200 });
  const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 220));
  const d = diag(page);
  console.log('\n=== ' + name + ' (' + route + ') token=' + (a && a.token ? 'ok' : 'MISSING') + ' ===');
  console.log(t);
  console.log('errors:', d.consoleErrors.length, '| bad http:', d.badResponses.length, '| pageErr:', d.pageErrors.length);
  if (d.badResponses.length) console.log('  http:', d.badResponses.slice(0, 6));
  await shot(page, 'run_' + name + '_dashboard');
}

await close(page);
