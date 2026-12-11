import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import type { Server } from 'node:http';
import { startEvidenceServer, stopEvidenceServer } from '../playwright.config';

/**
 * N-06 evidence: Hindi + Marathi voice widget interaction.
 *
 * WHAT THIS RECORDING ACTUALLY PROVES
 *  - The language switcher changes the persisted UI locale (hi-IN / mr-IN).
 *  - The Saathi widget accepts typed Hindi and Marathi prompts and receives a
 *    live reply from POST /api/assistant/:id/chat.
 *  - The push-to-talk button is rendered with the locale-appropriate label;
 *    when the browser has no SpeechRecognition constructor it stays disabled
 *    and shows the localised "not supported, type instead" message.
 *
 * It does NOT prove live microphone STT/TTS. Headless Chromium normally has no
 * working speech service; the recording shows the real fallback behaviour.
 */
const PORT = Number(process.env.E2E_VOICE_PORT ?? 4175);
const APP = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const VIDEO = path.resolve('reports/videos/n06-voice-hindi-marathi.webm');
let server: Server | undefined;

test.beforeAll(async () => { server = await startEvidenceServer(PORT); });
test.afterAll(async () => { await stopEvidenceServer(server); });

test.use({ baseURL: APP });

async function diagnostics(page: Page) {
  return page.evaluate(() => ({
    speechRecognition: 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window,
    speechSynthesis: 'speechSynthesis' in window,
    userAgent: navigator.userAgent,
  }));
}

test('N-06 Saathi widget in Hindi and Marathi, with honest STT fallback', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: path.resolve('reports/videos'), size: { width: 1280, height: 720 } },
    permissions: ['microphone'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  const caps = await (async () => {
    await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
    return diagnostics(page);
  })();
  console.log('[N-06] browser speech capabilities:', JSON.stringify(caps));

  // ---------------------------------------------------------------- Hindi
  await page.getByLabel('Choose language').selectOption('hi');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();
  await expect(page.getByText(/Hindi\/Marathi\/English/)).toBeVisible();

  const hiResponse = page.waitForResponse(
    (r) => r.url().includes('/api/assistant/') && r.request().method() === 'POST',
    { timeout: 30_000 },
  );
  await page.getByPlaceholder('Ask about crops, prices, orders...').fill('आज टमाटर का भाव क्या है?');
  await page.getByPlaceholder('Ask about crops, prices, orders...').press('Enter');
  const hi = await hiResponse;
  expect(hi.ok()).toBeTruthy();
  const hiBody = await hi.json();
  console.log('[N-06] Hindi chat reply:', JSON.stringify(hiBody.reply), 'lang=', hiBody.lang);
  await page.waitForTimeout(2500);

  // Press the real-time voice button. In headless this normally ends in an
  // explicit error banner; that is the honest result we record.
  const micButton = page.locator('button[title="Start real-time voice"]');
  await micButton.click();
  await page.waitForTimeout(3500);
  console.log('[N-06] voice state:', await page.locator('text=/^(Ready|Listening|Processing|Speaking|Error)/').allTextContents());
  console.log('[N-06] voice errors:', await page.locator('text=/Microphone|Failed to|Unable to/').allTextContents());
  await page.screenshot({ path: path.resolve('reports/screenshots/n06-voice-hindi-panel.png'), fullPage: false });

  // -------------------------------------------------------------- Marathi
  await page.locator('button[title="Close"]').click();
  await page.getByLabel('Choose language').selectOption('mr');
  await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
  await page.getByRole('button', { name: 'Open AI Assistant' }).click();

  const mrResponse = page.waitForResponse(
    (r) => r.url().includes('/api/assistant/') && r.request().method() === 'POST',
    { timeout: 30_000 },
  );
  await page.getByPlaceholder('Ask about crops, prices, orders...').fill('आज टमाटरचा भाव काय आहे?');
  await page.getByPlaceholder('Ask about crops, prices, orders...').press('Enter');
  const mr = await mrResponse;
  expect(mr.ok()).toBeTruthy();
  const mrBody = await mr.json();
  console.log('[N-06] Marathi chat reply:', JSON.stringify(mrBody.reply), 'lang=', mrBody.lang);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.resolve('reports/screenshots/n06-voice-marathi-panel.png'), fullPage: false });
  await page.locator('button[title="Close"]').click();

  // ------------------------------------- locale-aware push-to-talk (VoiceInput)
  await page.goto('/login');
  await page.getByPlaceholder('Mobile Number or Email').fill('farmer@demo.com');
  await page.getByPlaceholder('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/farmer\/dashboard/, { timeout: 30_000 });
  await page.goto('/farmer/produce');
  await expect(page.getByRole('button', { name: /Add Produce/ }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: /Add Produce/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Add Produce' })).toBeVisible();
  const modal = page.getByRole('heading', { name: 'Add Produce' }).locator('xpath=../..');
  await modal.getByPlaceholder('e.g. Nashik').fill('Nashik');

  const mic = page.locator('button[aria-label="बोलणे सुरू करा"]');
  const micCount = await mic.count();
  console.log('[N-06] Marathi VoiceInput button count=', micCount,
    'disabled=', micCount ? await mic.isDisabled() : 'n/a',
    'title=', micCount ? await mic.getAttribute('title') : 'n/a');
  await expect(page.getByText('Fair price · Tomato')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.resolve('reports/screenshots/n06-voiceinput-marathi.png'), fullPage: false });

  const video = page.video();
  await context.close();
  if (video) await video.saveAs(VIDEO);
});
