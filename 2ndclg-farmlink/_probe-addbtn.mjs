// Dump every element whose text contains "Add Produce" with enough context to
// tell the sidebar nav link apart from the page's action button.
import { launch, loginViaApi, close, BASE } from './_harness.mjs';

const page = await launch();
await loginViaApi(page, 'farmer@demo.com');
await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 120000 });
await page.waitForTimeout(4000);

const info = await page.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('button, a, [role="button"]')) {
    const t = (el.innerText || '').trim();
    if (!t.includes('Add Produce')) continue;
    const r = el.getBoundingClientRect();
    const path = [];
    let n = el;
    for (let i = 0; i < 5 && n; i++) { path.push(n.tagName.toLowerCase() + (n.className ? '.' + String(n.className).split(' ')[0] : '')); n = n.parentElement; }
    out.push({
      tag: el.tagName,
      text: t.slice(0, 40),
      cls: String(el.className).slice(0, 70),
      href: el.getAttribute('href'),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inAside: !!el.closest('aside'),
      inNav: !!el.closest('nav'),
      inMain: !!el.closest('main'),
      ancestorPath: path.join(' < '),
    });
  }
  return out;
});
console.log(JSON.stringify(info, null, 2));

await close(page);
