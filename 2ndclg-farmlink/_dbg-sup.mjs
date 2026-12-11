const API='http://localhost:3011', BASE='http://localhost:5173';
const login=await fetch(`${API}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'buyer@demo.com',password:'password123'})}).then(r=>r.json());
const token=login.token??login.data?.token, user=login.user??login.data?.user;
const {chromium}=await import('playwright');
const b=await chromium.launch(); const c=await b.newContext();
await c.addInitScript(([t,u])=>{localStorage.setItem('kn_token',t);localStorage.setItem('kisanexus_token',t);localStorage.setItem('kn_user',JSON.stringify(u));localStorage.setItem('kisanexus_user',JSON.stringify(u));},[token,user]);
const p=await c.newPage();
await p.goto(`${BASE}/buyer/suppliers`,{waitUntil:'domcontentloaded',timeout:90000});
await p.waitForTimeout(6000);
const out = await p.evaluate(async () => {
  const m = await import('/src/system/store.ts');
  const db = m.db;
  const ids = ['cmudv40ph000lyiw0nb6crbis','cmudv40qj000vyiw0fzshcwsk'];
  return {
    fpos: db.fpos.map(f=>({id:f.id,name:f.name,userId:f.userId,backendId:f.backendId})),
    farmersHit: ids.map(id=>db.farmers.find(f=>f.id===id)),
    usersHit: ids.map(id=>db.users.find(u=>u.id===id)),
    produceSample: db.produce.filter(pp=>(pp.fpoId||pp.farmerId)==='cmudv40ph000lyiw0nb6crbis').slice(0,2).map(pp=>({id:pp.id,fpoId:pp.fpoId,farmerId:pp.farmerId,sellerType:pp.sellerType,crop:pp.cropName})),
  };
});
console.log(JSON.stringify(out,null,1).slice(0,3000));
await b.close();
