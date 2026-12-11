import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const { chromium } = require_('C:/Users/darak/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright');
const BASE = 'http://localhost:5173', API = 'http://localhost:3011';

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();

const resp = await ctx.request.post(API + '/api/auth/login', { data: { email: 'farmer@demo.com', password: 'password123' } });
const body = await resp.json();
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 15000 });
await page.evaluate((d) => {
  localStorage.setItem('kisanexus_token', d.token);
  localStorage.setItem('kn_token', d.token);
  localStorage.setItem('kn_user', JSON.stringify(d.user));
  localStorage.setItem('kisanexus_user', JSON.stringify(d.user));
}, body);
try { await page.goto(BASE + '/farmer/produce', { waitUntil: 'domcontentloaded', timeout: 20000 }); } catch (e) {}
await new Promise((r) => setTimeout(r, 15000));

const info = await page.evaluate(async () => {
  const mod = await import('/src/system/store.ts');
  const sess = await import('/src/system/session.ts');
  const db = mod.db;
  const actor = sess.getActorIds('FARMER');
  return {
    actorFarmerId: actor.farmerId,
    actorUserId: actor.userId,
    dbFarmersCount: db.farmers.length,
    dbFarmers: db.farmers.map((f) => ({ id: f.id, userId: f.userId, code: f.code })),
    dbProduceCount: db.produce.length,
    dbProduce: db.produce.slice(0, 8).map((p) => ({ crop: p.cropName, farmerId: p.farmerId, fpoId: p.fpoId, status: p.status })),
    matchingCount: db.produce.filter((p) => p.farmerId === actor.farmerId).length,
    lsKnUser: localStorage.getItem('kn_user'),
  };
}).catch((e) => ({ err: String(e) }));

console.log(JSON.stringify(info, null, 2));
try { await browser.close(); } catch {}
