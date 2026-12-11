import { chromium } from '@playwright/test';

const browser = await chromium.launch({ headless: false, slowMo: 700 });
const page = await browser.newPage();
const snap = (name) => page.screenshot({ path: '/tmp/' + name + '.png', fullPage: true });

let results = { pass: 0, fail: 0, errors: [] };
const log = (msg, ok = true) => {
  console.log((ok ? '✅' : '❌') + ' ' + msg);
  if (ok) results.pass++; else { results.fail++; results.errors.push(msg); }
};

// ============ STEP 1: LOGIN ============
console.log('\n========================================');
console.log('STEP 1: LOGIN AS FARMER');
console.log('========================================\n');
await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await snap('step1-login');

const emailInput = page.locator('input[type="email"], input[name="email"], input[placeholder*="email" i]').first();
const passwordInput = page.locator('input[type="password"], input[name="password"]').first();

if (await emailInput.count() > 0) {
  await emailInput.fill('farmer@demo.com');
  await passwordInput.fill('password123');
  log('Login credentials filled');
}

const loginBtn = page.locator('button:has-text("Login"), button:has-text("Sign in"), button:has-text("sign in")').first();
if (await loginBtn.count() > 0) {
  await loginBtn.click();
  await page.waitForTimeout(3000);
  await snap('step1-after-login');
  const url = page.url();
  if (url.includes('/farmer/dashboard')) {
    log('Login successful — redirected to farmer dashboard', true);
  } else {
    log('Login redirected to: ' + url, false);
  }
};

const clickAllButtons = async (pageName) => {
  const buttons = page.locator('button:visible');
  const count = await buttons.count();
  log(pageName + ': found ' + count + ' visible buttons');
  for (let i = 0; i < count; i++) {
    try {
      const txt = await buttons.nth(i).textContent();
      await buttons.nth(i).click({ force: true, timeout: 5000 });
      await page.waitForTimeout(800);
      log(pageName + ' button #' + i + ' (' + (txt || 'no text').trim().slice(0, 40) + ')', true);
    } catch (e) {
      log(pageName + ' button #' + i + ' FAILED: ' + e.message.slice(0, 80), false);
    }
  }
};

const fillAllInputs = async (pageName) => {
  const inputs = page.locator('input:visible:not([type="hidden"]):not([type="file"])');
  const count = await inputs.count();
  log(pageName + ': found ' + count + ' visible inputs');
  for (let i = 0; i < count; i++) {
    try {
      const type = await inputs.nth(i).getAttribute('type') || 'text';
      const placeholder = await inputs.nth(i).getAttribute('placeholder') || '';
      if (type === 'number') {
        await inputs.nth(i).fill('50');
      } else if (placeholder.toLowerCase().includes('crop')) {
        await inputs.nth(i).fill('Tomato');
      } else if (placeholder.toLowerCase().includes('price') || placeholder.toLowerCase().includes('rate')) {
        await inputs.nth(i).fill('3150');
      } else if (placeholder.toLowerCase().includes('qty') || placeholder.toLowerCase().includes('quantity')) {
        await inputs.nth(i).fill('60');
      } else if (placeholder.toLowerCase().includes('location') || placeholder.toLowerCase().includes('address')) {
        await inputs.nth(i).fill('Nashik, Maharashtra');
      } else if (placeholder.toLowerCase().includes('name')) {
        await inputs.nth(i).fill('Test Farm');
      } else {
        await inputs.nth(i).fill('test');
      }
      log(pageName + ' input #' + i + ' (' + type + ') filled', true);
    } catch (e) {
      log(pageName + ' input #' + i + ' FAILED: ' + e.message.slice(0, 80), false);
    }
  }
};