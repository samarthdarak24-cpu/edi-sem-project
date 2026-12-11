import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, close } from './_harness.mjs';

const targets = [
  { email: 'farmer@demo.com', route: '/farmer/logistics' },
  { email: 'buyer@demo.com', route: '/buyer/requirements' },
];

const page = await launch({ viewport: { width: 1440, height: 900 } });

for (const t of targets) {
  await loginViaApi(page, t.email);
  await page.waitForTimeout(800);
  resetDiag(page);
  await goto(page, t.route, { wait: 6000 }); // longer wait for data sync
  const h = await pageHealth(page);
  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 700));
  const d = diag(page);
  console.log(`\n=== ${t.route} (${t.email}) — wait 6s ===`);
  console.log('h1:', h.h1, '| bodyLen:', h.bodyLen);
  console.log('BODY TEXT:\n', bodyText);
  const conFiltered = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
  console.log('consoleErrors:', conFiltered.length);
  conFiltered.forEach((e) => console.log('   CON:', e.slice(0, 300)));
}

await close(page);
console.log('\nDONE');
