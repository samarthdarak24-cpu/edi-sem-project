// Inspect the two remaining thin routes: /farmer/traceability and /buyer/quality.
import { launch, loginViaApi, close, BASE } from './_harness.mjs';

const page = await launch();

for (const [email, route] of [
  ['farmer@demo.com', '/farmer/traceability'],
  ['buyer@demo.com', '/buyer/quality'],
]) {
  await loginViaApi(page, email);
  await page.goto(BASE + route, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const txt = await page.evaluate(() => document.body.innerText);
  console.log(`\n========== ${route} (${email}) ==========`);
  console.log(txt.slice(0, 1400));
  const html = await page.evaluate(() => document.querySelector('main')?.innerHTML?.length ?? 0);
  console.log(`\n[main innerHTML length=${html}]`);
}

await close(page);
