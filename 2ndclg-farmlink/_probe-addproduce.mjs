// Focused probe: does the farmer "Add Produce" flow open a modal and can a lot
// be created through the UI? Prints every button/label it finds so we can see
// what the page actually exposes.
import { launch, loginViaApi, close, BASE, shot } from './_harness.mjs';

const page = await launch();
await loginViaApi(page, 'farmer@demo.com');
await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForTimeout(4000);

const buttons = await page.evaluate(() =>
  Array.from(document.querySelectorAll('button, a[role="button"]'))
    .map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim())
    .filter(Boolean)
);
console.log('=== BUTTONS ON /farmer/produce ===');
console.log(buttons.join(' | '));

console.log('\n=== VISIBLE TEXT (first 900) ===');
const txt = await page.evaluate(() => document.body.innerText);
console.log(txt.slice(0, 900));

// Try to open the add-produce UI.
const candidates = ['Add Produce', 'Add produce', 'New Lot', 'Add Lot', 'Publish Produce'];
for (const c of candidates) {
  const el = page.locator(`button:has-text("${c}")`).first();
  const n = await el.count().catch(() => 0);
  console.log(`\nbutton "${c}" count=${n}`);
}

const add = page.locator('button:has-text("Add Produce")').first();
if (await add.count().catch(() => 0)) {
  await add.click();
  await page.waitForTimeout(2000);
  const after = await page.evaluate(() => document.body.innerText);
  console.log('\n=== AFTER CLICKING "Add Produce" (first 1200) ===');
  console.log(after.slice(0, 1200));
  const inputs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('input, select, textarea')).map((i) => ({
      tag: i.tagName, type: i.type || '', ph: i.placeholder || '', name: i.name || '',
    }))
  );
  console.log('\n=== FORM CONTROLS ===');
  console.log(JSON.stringify(inputs, null, 1));
  await shot(page, 'probe-addproduce');
}

await close(page);
