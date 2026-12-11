import { chromium } from 'playwright';

const WEB = 'http://localhost:5173';
const browser = await chromium.launch({ headless: true });
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail: String(detail).slice(0, 220) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ::  ${String(detail).slice(0, 180)}`);
};

const dialogMessages = [];
async function loginAs(email, password, role) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  page.on('dialog', async (d) => { dialogMessages.push(d.message()); await d.dismiss(); });
  await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('input[placeholder="Mobile Number or Email"]').fill(email);
  await page.locator('input[placeholder="Password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(`**/${role}/dashboard`, { timeout: 20_000 }).catch(() => {});
  return { ctx, page };
}

// 1. Strict login: wrong password must be rejected and stay on /login.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  page.on('dialog', async (d) => { dialogMessages.push(d.message()); await d.dismiss(); });
  await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('input[placeholder="Mobile Number or Email"]').fill('farmer@demo.com');
  await page.locator('input[placeholder="Password"]').fill('definitely-wrong');
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(3000);
  check(
    'wrong password rejected with credential message',
    dialogMessages.some((m) => /invalid email or password/i.test(m)) &&
      !dialogMessages.some((m) => /session expired/i.test(m)) &&
      page.url().includes('/login'),
    `${dialogMessages.join(' | ') || 'no dialog'} @ ${page.url()}`,
  );
  await page.screenshot({ path: 'reports/final-verify-login-rejected.png' });
  await ctx.close();
  dialogMessages.length = 0;
}

// 2. Farmer UI login + payments notice + current mandi observation.
{
  const { ctx, page } = await loginAs('farmer@demo.com', 'password123', 'farmer');
  check('farmer demo login routes to /farmer/dashboard', page.url().includes('/farmer/dashboard'), page.url());

  await page.goto(WEB + '/farmer/payments', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(4000);
  const payText = await page.locator('main').innerText().catch(() => '');
  check(
    'farmer payments shows simulation notice',
    /simulated payments/i.test(payText) && /no real money/i.test(payText),
    payText.match(/Simulated payments[^\n]*/i)?.[0] ?? 'notice not found',
  );
  await page.screenshot({ path: 'reports/final-verify-farmer-payments.png' });

  await page.goto(WEB + '/farmer/price', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(8000);
  let priceText = await page.locator('body').innerText().catch(() => '');
  if (!/11 Dec 2026/.test(priceText)) {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(8000);
    priceText = await page.locator('body').innerText().catch(() => '');
  }
  const dateLine = priceText.match(/11 Dec 2026/)?.[0] ?? '';
  check(
    'mandi UI shows current observation date',
    /Live Mandi Prices/.test(priceText) && /11 Dec 2026/.test(priceText),
    `${dateLine || 'date not found'}; page=${priceText.length} chars`,
  );
  await page.screenshot({ path: 'reports/final-verify-farmer-mandi.png' });
  await ctx.close();
}

// 3. Buyer UI login + buyer payments notice.
{
  const { ctx, page } = await loginAs('buyer@demo.com', 'password123', 'buyer');
  check('buyer demo login routes to /buyer/dashboard', page.url().includes('/buyer/dashboard'), page.url());
  await page.goto(WEB + '/buyer/payments', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(4000);
  const text = await page.locator('main').innerText().catch(() => '');
  check(
    'buyer payments shows simulation notice',
    /simulated payments/i.test(text) && /no real money/i.test(text),
    text.match(/Simulated payments[^\n]*/i)?.[0] ?? 'notice not found',
  );
  await page.screenshot({ path: 'reports/final-verify-buyer-payments.png' });
  await ctx.close();
}

// 4. Public landing: disclosure + illustrative labels; no RBI/ISO claims.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.goto(WEB + '/', { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(4000);
  const body = await page.locator('body').innerText();
  check('footer demo disclosure present', /demonstration platform/i.test(body) && /no real money moves/i.test(body), 'footer disclaimer');
  check('home preview uses observed-price wording', /Mandi Prices/i.test(body) && /Latest observed rates/i.test(body), 'preview labels');
  check('no RBI nodal-account claim on landing', !/RBI (regulated|authorized) nodal/i.test(body), 'claim removed');
  await page.screenshot({ path: 'reports/final-verify-landing.png', fullPage: false });
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\nFINAL VERIFY ${results.length - failed.length}/${results.length} PASS`);
process.exit(failed.length ? 1 : 0);
