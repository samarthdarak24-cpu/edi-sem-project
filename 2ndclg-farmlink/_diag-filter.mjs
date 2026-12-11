import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'farmer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token); localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kn_user', JSON.stringify(d.user)); localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 20000 });
await new Promise((r) => setTimeout(r, 8000));
const out = await page.evaluate(() => {
  const d = window.__knDb;
  const me = JSON.parse(localStorage.getItem('kn_user') || '{}');
  const myFarmer = d.farmers.find((f) => f.userId === me.id);
  const produce = d.produce.map((p) => ({ crop: p.cropName, farmerId: p.farmerId, fpoId: p.fpoId, status: p.status, listingStatus: p.listingStatus }));
  return {
    meId: me.id,
    myFarmerId: myFarmer ? myFarmer.id : null,
    myFarmerCode: myFarmer ? myFarmer.code : null,
    totalProduce: d.produce.length,
    produce,
    matches: myFarmer ? d.produce.filter((p) => p.farmerId === myFarmer.id).length : 'no-farmer-row',
  };
}).catch((e) => ({ err: String(e).slice(0, 200) }));
console.log(JSON.stringify(out, null, 1).slice(0, 2600));
await browser.close();
