// Journey 4: a requirement too large for one supplier must be fulfilled by a
// MULTI_SUPPLIER aggregated proposal with per-supplier allocations.
const API = 'http://localhost:3011/api';
const login = async (email) =>
  (await (await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  })).json()).token;

async function api(token, method, path, body) {
  const r = await fetch(`${API}${path}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, body: j && typeof j === 'object' && 'data' in j ? j.data : j, raw: j };
}

(async () => {
  const t = await login('buyer@demo.com');

  // Large enough that no single listing can cover it.
  const req = await api(t, 'POST', '/buyer/requirements', {
    cropName: 'Tomato', quantity: 25000, unit: 'kg', qualityRequired: 'A',
    minPrice: 20, maxPrice: 60, deliveryLocation: 'Pune', deliveryDistrict: 'Pune',
  });
  const rid = req.body?.id;
  console.log(`requirement ${req.body?.requirementCode} qty=${req.body?.quantity}`);

  await api(t, 'POST', `/buyer/requirements/${rid}/match`, {});
  const m = await api(t, 'GET', `/buyer/requirements/${rid}/matches`);
  const matches = m.body?.matches ?? m.body ?? [];
  console.log(`candidates=${Array.isArray(matches) ? matches.length : 0}`);
  for (const x of (Array.isArray(matches) ? matches : []).slice(0, 6)) {
    console.log(`   ${x.supplierName?.padEnd(28)} avail=${String(x.availableQuantity).padEnd(7)} score=${x.matchScore}`);
  }

  const p = await api(t, 'POST', `/buyer/requirements/${rid}/proposals`, {});
  const prop = p.body;
  console.log(`\nproposal ${prop?.proposalCode} kind=${prop?.kind} suppliers=${prop?.supplierCount} qty=${prop?.totalQuantity} coverage=${prop?.coveragePct}%`);

  const allocs = await api(t, 'GET', `/buyer/requirements/${rid}/proposals`);
  const list = allocs.body?.proposals ?? allocs.body ?? [];
  const first = list[0];
  console.log(`allocations rows: ${first?.allocations?.length ?? 'n/a'}`);
  for (const a of (first?.allocations ?? [])) {
    console.log(`   ${a.supplierName?.padEnd(28)} ${a.quantity} ${a.cropName} @ ₹${a.pricePerUnit} score=${a.matchScore}`);
  }

  const acc = await api(t, 'POST', `/buyer/proposals/${prop.id}/accept`, {});
  const o = acc.body?.order ?? acc.body;
  console.log(`\naccept -> order=${o?.orderNumber} status=${o?.status} total=₹${o?.totalAmount}`);
  console.log(`children=${acc.body?.children?.length ?? 'n/a'} allocations=${acc.body?.allocations?.length ?? 'n/a'}`);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
