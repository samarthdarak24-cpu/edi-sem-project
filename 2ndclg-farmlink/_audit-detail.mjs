import { chromium } from 'playwright';
const emails={fpo:'fpo@demo.com',buyer:'buyer@demo.com'};
const targets=[['fpo','lots'],['fpo','quality'],['buyer','escrow'],['buyer','logistics'],['buyer','quality']];
for(const role of ['fpo','buyer']){
 const login=await fetch('http://localhost:3011/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:emails[role],password:'password123'})}).then(r=>r.json());
 const b=await chromium.launch({headless:true});const p=await b.newPage({viewport:{width:1440,height:900}});
 await p.addInitScript(d=>{localStorage.setItem('kisanexus_token',d.token);localStorage.setItem('kn_token',d.token);localStorage.setItem('kisanexus_user',JSON.stringify(d.user))},login);
 for(const [r,seg] of targets.filter(t=>t[0]===role)){
  await p.goto(`http://localhost:5173/${r}/${seg}`,{waitUntil:'domcontentloaded'});await p.waitForTimeout(3500);
  const t=await p.locator('body').innerText();
  console.log(`\n========== ${r}/${seg} ==========`);
  console.log(t.slice(0,5000));
 }
 await b.close();
}
