// Diagnose why /fpo/settlements renders 0 rows in the live browser.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9223;
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--no-default-browser-check',
  '--user-data-dir=C:/Users/darak/Downloads/farmlink/.tmp-chrome-diag', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWs() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const tabs = await res.json();
      const page = tabs.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(300);
  }
  throw new Error('chrome did not expose a page target');
}

const ws = new WebSocket(await getWs());
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const send = (method, params = {}) => new Promise((res) => {
  const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params }));
});
const evaluate = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.text };
  return r.result?.result?.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://localhost:5173/login' });
await sleep(3000);

// Log in as the FPO against the real backend, then stash the session.
const login = await evaluate(`(async () => {
  const r = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'sahyadri@kisanexus.com', password: 'password123' }),
  });
  const j = await r.json();
  if (!j.token) return 'FAIL ' + JSON.stringify(j).slice(0, 200);
  localStorage.setItem('kn_token', j.token);
  localStorage.setItem('kisanexus_token', j.token);
  localStorage.setItem('kn_user', JSON.stringify(j.user));
  localStorage.setItem('kisanexus_user', JSON.stringify(j.user));
  return 'OK:' + j.user.role + ' id=' + j.user.id;
})()`);
console.log('login:', login);

await send('Page.navigate', { url: 'http://localhost:5173/fpo/settlements' });
await sleep(9000);

const diag = await evaluate(`(() => {
  const rows = document.querySelectorAll('[data-testid="settlements-row"]').length;
  const bodyText = (document.body.innerText || '').slice(0, 600);
  const stored = localStorage.getItem('kn_user');
  return { rows, stored, bodyText };
})()`);
console.log('rows:', diag?.rows);
console.log('stored user:', diag?.stored);
console.log('--- page text ---');
console.log(diag?.bodyText);

ws.close();
chrome.kill();
await sleep(300);
process.exit(0);
