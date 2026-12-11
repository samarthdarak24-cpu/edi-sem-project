import { launch, goto, shot, diag, resetDiag, pageHealth, loginViaApi, close } from './_harness.mjs';

const targets = [
  { email: 'farmer@demo.com', route: '/farmer/farm' },
  { email: 'farmer@demo.com', route: '/farmer/quality-verify' },
  { email: 'fpo@demo.com', route: '/fpo/schemes' },
];

const page = await launch({ viewport: { width: 1440, height: 900 } });

for (const t of targets) {
  await loginViaApi(page, t.email);
  await page.waitForTimeout(800);
  resetDiag(page);
  await goto(page, t.route, { wait: 3000 });
  const h = await pageHealth(page);
  const d = diag(page);
  const reFiltered = d.badResponses.filter((m) => !/favicon/i.test(m));
  const conFiltered = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
  console.log(`\n=== ${t.route} (${t.email}) ===`);
  console.log('h1:', h.h1, '| bodyLen:', h.bodyLen, '| hasUndefined:', h.hasUndefined, '| hasNaN:', h.hasNaN);
  console.log('consoleErrors:', conFiltered.length);
  conFiltered.forEach((e) => console.log('   CON:', e.slice(0, 400)));
  console.log('pageErrors:', d.pageErrors.length);
  d.pageErrors.forEach((e) => console.log('   PAGEERR:', e.slice(0, 400)));
  console.log('badResponses:', reFiltered.length);
  reFiltered.forEach((e) => console.log('   HTTP:', e.slice(0, 300)));
  await shot(page, `recheck_${t.route.replace(/\//g, '_')}`);
}

await close(page);
console.log('\nDONE');
