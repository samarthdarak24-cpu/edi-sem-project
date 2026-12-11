// Mounts the Saathi voice-assistant widget in a real DOM, opens the panel and
// sends a message through the live Express backend (POST /api/assistant/:id/chat),
// then asserts the assistant actually answered instead of erroring.
import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:3011';

// jsdom resolves relative URLs against http://localhost/ and Node's fetch needs
// an absolute URL, so rewrite the app's /api calls onto the running backend.
const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input?.url;
  if (url && url.startsWith('/')) return nativeFetch(API_ORIGIN + url, init);
  return nativeFetch(input, init);
};

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

let checks = 0;
let failures = 0;
function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures += 1;
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

const host = document.getElementById('root');
const container = document.createElement('div');
host.appendChild(container);

const { VoiceAssistant } = await vite.ssrLoadModule('/src/components/VoiceAssistant/VoiceAssistant.tsx');

await act(async () => {
  const root = createRoot(container);
  root.render(React.createElement(VoiceAssistant));
});

const text = () => (container.textContent || '').replace(/\s+/g, ' ').trim();
const settle = async (ms = 400) => {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, ms / 8)); });
  }
};

await settle(200);

// ── 1. The launcher button is mounted on every page ──────────────────────────
const launcher = container.querySelector('button[title="Open AI Assistant (Saathi)"]');
check('launcher button renders', !!launcher);
check('panel closed by default', !text().includes('Farmilink Saathi'));

// ── 2. Opening the panel ─────────────────────────────────────────────────────
await act(async () => { launcher?.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
await settle(150);

check('panel opens with header', text().includes('Farmilink Saathi'));
check('greeting shown', text().includes('Namaste'));
check('suggestions shown', text().includes("What is today's onion price?"));
check('status indicator shown', /Ready|Listening|Processing|Speaking/.test(text()));

// ── 3. Round-trip a real message to the backend ──────────────────────────────
const question = "What is today's onion price?";
const suggestion = [...container.querySelectorAll('button')]
  .find((b) => (b.textContent || '').includes('onion price'));
check('suggestion button found', !!suggestion);

await act(async () => { suggestion?.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
await settle(2500);

const after = text();
check('user message rendered', after.includes(question));

// The assistant bubble must be present and must not be one of the error strings.
const ERROR_MARKERS = [
  'Text assistant is unavailable',
  'Network error',
  'Backend and mock fallback unavailable',
  'Something went wrong',
];
const errorSeen = ERROR_MARKERS.find((m) => after.includes(m));
check('no assistant error surfaced', !errorSeen, errorSeen || '');

// Strip the echoed question to isolate the reply body.
const replyBody = after.split(question).slice(1).join(' ').trim();
check('assistant produced a reply', replyBody.length > 40, `${replyBody.length} chars`);

// Guard against a false pass: VoicePanel has a hardcoded fallback string that is
// shown when the backend returns success but no reply body.
const FRONTEND_FALLBACK =
  'I can help with crops, prices, orders, schemes, listings, and marketplace workflows.';
check('reply is not the hardcoded frontend fallback', !replyBody.startsWith(FRONTEND_FALLBACK),
  replyBody.slice(0, 60));

// The live backend answers either from Gemini or from its offline rule-based
// handler; both carry these markers.
check('reply came from the backend',
  /offline demo mode|direct commands|list my produce|show mandi prices|Gemini/i.test(replyBody),
  replyBody.slice(0, 90));

console.log(`\nVOICE_WIDGET checks=${checks} failures=${failures}`);
await vite.close();
process.exit(failures ? 1 : 0);
