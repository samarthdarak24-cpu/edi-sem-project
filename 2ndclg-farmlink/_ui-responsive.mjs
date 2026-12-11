// Responsive QA: check key pages at desktop / laptop / mobile for horizontal
// overflow, console errors and blank bodies.
import { launch, goto, diag, resetDiag, pageHealth, loginViaApi, close } from './_harness.mjs';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'laptop', width: 1280, height: 720 },
  { name: 'mobile', width: 390, height: 844 },
];

const PAGES = [
  { email: 'farmer@demo.com', route: '/farmer/dashboard' },
  { email: 'farmer@demo.com', route: '/farmer/produce' },
  { email: 'farmer@demo.com', route: '/farmer/marketplace' },
  { email: 'farmer@demo.com', route: '/farmer/logistics' },
  { email: 'buyer@demo.com', route: '/buyer/requirements' },
  { email: 'buyer@demo.com', route: '/buyer/orders' },
  { email: 'buyer@demo.com', route: '/buyer/payments' },
  { email: 'fpo@demo.com', route: '/fpo/stock-hub' },
  { email: 'fpo@demo.com', route: '/fpo/orders' },
  { email: 'admin@demo.com', route: '/admin/dashboard' },
  { email: 'admin@demo.com', route: '/admin/settlements' },
];

const page = await launch({ viewport: { width: 1440, height: 900 } });
const issues = [];

for (const vp of VIEWPORTS) {
  console.log(`\n=== ${vp.name} ${vp.width}x${vp.height} ===`);
  await page.setViewportSize({ width: vp.width, height: vp.height });
  for (const p of PAGES) {
    await loginViaApi(page, p.email);
    await page.waitForTimeout(500);
    resetDiag(page);
    await goto(page, p.route, { wait: 2500 });
    const overflow = await page.evaluate(() => {
      const de = document.documentElement;
      return { scrollW: de.scrollWidth, clientW: de.clientWidth, over: de.scrollWidth - de.clientWidth };
    });
    const h = await pageHealth(page);
    const d = diag(page);
    const conErr = d.consoleErrors.filter((m) => !/favicon|React DevTools|WebSocket|Download the React/i.test(m));
    const bad = overflow.over > 4 || h.bodyLen < 300 || conErr.length || d.pageErrors.length;
    const flags = [
      overflow.over > 4 ? `OVERFLOW(+${overflow.over}px)` : '',
      h.bodyLen < 300 ? `THIN(${h.bodyLen})` : '',
      conErr.length ? `CON(${conErr.length})` : '',
      d.pageErrors.length ? `PGERR(${d.pageErrors.length})` : '',
    ].filter(Boolean);
    console.log(`${bad ? '✗' : '✓'} ${p.route.padEnd(26)} body=${String(h.bodyLen).padEnd(5)} ${flags.join(' ')}`);
    if (bad) issues.push({ vp: vp.name, route: p.route, flags, conErr: conErr.slice(0, 2) });
  }
}

console.log(`\n${'='.repeat(60)}`);
console.log(`responsive issues: ${issues.length}`);
issues.forEach((i) => console.log(`  ${i.vp} ${i.route} -> ${i.flags.join(' ')}`));
await close(page);
