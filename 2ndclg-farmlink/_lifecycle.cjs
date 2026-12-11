const API = 'http://127.0.0.1:3011/api';
const PASS = 'password123';
async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASS }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return j.token || j.data?.token;
}
const H = (t) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${t}` });
async function call(method, path, tok, body) {
  const r = await fetch(`${API}${path}`, { method, headers: H(tok), body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, ok: r.ok, j };
}

const ONION = 'cmxim741n004y755gm5kk2dth';
const TOMATO = 'cmxim743h0058755g2qrn38bx';

(async () => {
  const buyer = await login('buyer@demo.com');
  const fpo = await login('fpo@demo.com');
  const log = [];

  // 1. pay onion
  let r = await call('POST', `/orders/${ONION}/pay`, buyer, { method: 'UPI' });
  log.push(['pay onion', r.status, r.j?.message ?? r.j?.error ?? (r.j?.data?.status || r.j?.status)]);
  // 2. FPO accept onion
  r = await call('POST', `/fpo/orders/${ONION}/accept`, fpo, {});
  log.push(['fpo accept onion', r.status, r.j?.message ?? r.j?.error ?? (r.j?.data?.status || r.j?.status)]);
  // 3. FPO ship onion
  r = await call('POST', `/fpo/orders/${ONION}/ship`, fpo, {});
  log.push(['fpo ship onion', r.status, r.j?.message ?? r.j?.error ?? (r.j?.data?.status || r.j?.status)]);
  // 4. buyer confirm onion
  r = await call('POST', `/orders/${ONION}/confirm-delivery`, buyer, {});
  log.push(['buyer confirm onion', r.status, r.j?.message ?? r.j?.error ?? (r.j?.data?.status || r.j?.status)]);

  // 5. cancel tomato
  r = await call('POST', `/buyer/orders/${TOMATO}/cancel`, buyer, {});
  log.push(['buyer cancel tomato', r.status, r.j?.message ?? r.j?.error ?? (r.j?.data?.status || r.j?.status)]);

  // 6. final states
  const bo = await call('GET', '/buyer/orders?limit=200', buyer);
  const arr = bo.j?.orders ?? bo.j?.data?.orders ?? [];
  const onion = arr.find((o) => o.id === ONION);
  const tomato = arr.find((o) => o.id === TOMATO);
  log.push(['onion final', onion?.status, 'pay=' + onion?.paymentStatus]);
  log.push(['tomato final', tomato?.status, 'pay=' + tomato?.paymentStatus]);

  // 7. payments page
  const pay = await call('GET', '/buyer/payments?limit=50', buyer);
  const payArr = pay.j?.payments ?? pay.j?.data?.payments ?? [];
  const onionPay = payArr.find((p) => p.orderId === ONION);
  log.push(['buyer payments count', payArr.length, 'onionPay=' + (onionPay ? onionPay.status + ':' + onionPay.amount : 'none')]);

  // 8. notifications
  const n = await call('GET', '/notifications', buyer);
  const nArr = n.j?.notifications ?? n.j?.data?.notifications ?? [];
  log.push(['buyer notifications', nArr.length]);

  for (const l of log) console.log(l.join('  |  '));
})();
