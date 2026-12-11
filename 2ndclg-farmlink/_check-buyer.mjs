const API='http://localhost:3011', BASE='http://localhost:5173';
const login=await fetch(`${API}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})}).then(r=>r.json());
const token=login.token??login.data?.token, user=login.user??login.data?.user;
const {chromium}=await import('playwright');
const b=await chromium.launch(); const c=await b.newContext({viewport:{width:1440,height:1100}});
await c.addInitScript(([t,u])=>{localStorage.setItem('kn_token',t);localStorage.setItem('kisanexus_token',t);localStorage.setItem('kn_user',JSON.stringify(u));localStorage.setItem('kisanexus_user',JSON.stringify(u));},[token,user]);
const p=await c.newPage(); const errs=[];
p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
p.on('pageerror',e=>errs.push('PAGEERROR '+String(e).slice(0,160)));
for (const [n,path] of [['marketplace','/buyer/marketplace'],['suppliers','/buyer/suppliers'],['orders','/buyer/orders'],['quality','/buyer/quality'],['payments','/buyer/payments'],['ai-insights','/buyer/ai-insights']]) {
  errs.length=0;
  await p.goto(`${BASE}${path}`,{waitUntil:'domcontentloaded',timeout:90000});
  await p.waitForTimeout(4500);
  const txt=(await p.locator('body').innerText()).replace(/\s*\n\s*/g,' | ');
  console.log(`\n=== ${n} ===`);
  console.log(txt.slice(300,1500));
  if(errs.length) console.log('!! ERR:',[...new Set(errs)].slice(0,4).join(' ;; '));
}
await b.close();
