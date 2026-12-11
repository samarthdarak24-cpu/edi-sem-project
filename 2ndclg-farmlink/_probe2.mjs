import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const b = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--host-resolver-rules=MAP localhost 127.0.0.1'] });
const p = await b.newPage();
for (const u of ['http://127.0.0.1:5173/', 'http://localhost:3011/api/health', 'http://127.0.0.1:3011/api/health']) {
  try {
    const r = await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 12000 });
    console.log('OK', u, r?.status());
  } catch (e) { console.log('FAIL', u, e.message.split('\n')[0]); }
}
await b.close();
