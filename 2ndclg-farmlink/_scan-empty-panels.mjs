import { chromium } from 'playwright';
const routes={fpo:['dashboard','farmers','produce','stock-hub','aggregation','lots','listings','inventory','notifications','profile','settlements','orders','buyers','marketplace','requirements','quality','certificates','payments','logistics','traceability','analytics','reports','ai-insights','schemes','assistant','settings','blockchain'],buyer:['dashboard','marketplace','orders','suppliers','procurement','bulk-procurement','insights','profile','requirements','matches','bids','quality','traceability','payments','escrow','logistics','analytics','ai-insights','schemes','assistant','blockchain','settings']};
const emails={fpo:'fpo@demo.com',buyer:'buyer@demo.com'};
for(const [role,segs] of Object.entries(routes)){
 const login=await fetch('http://127.0.0.1:3011/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:emails[role],password:'password123'})}).then(r=>r.json());
 const b=await chromium.launch({headless:true});const p=await b.newPage({viewport:{width:1440,height:1000}});
 await p.addInitScript(d=>{localStorage.setItem('kisanexus_token',d.token);localStorage.setItem('kn_token',d.token);localStorage.setItem('kisanexus_user',JSON.stringify(d.user));localStorage.setItem('kisanexus_mode','live')},login);
 for(const seg of segs){
  await p.goto(`http://localhost:5173/${role}/${seg}`,{waitUntil:'domcontentloaded'});await p.waitForTimeout(3200);
  const t=await p.evaluate(()=>{const ms=[...document.querySelectorAll('main')];return (ms[ms.length-1]?.innerText||'').replace(/\s+/g,' ')});
  const m=t.match(/No (?:member lots|bulk suppliers|data|results|records|suppliers|orders|payments|requirements|batches)[^.]{0,60}|Nothing to show/gi);
  if(m) console.log('EMPTY-PANEL',role,seg,'::',[...new Set(m)].join(' | '));
 }
 await b.close();
}
console.log('scan complete');
