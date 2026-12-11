import { PrismaClient } from '@prisma/client';
const B = 'http://127.0.0.1:3011/api';
const login = async (email, password) => {
  const r = await fetch(B + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return { s: r.status, b: await r.json().catch(() => ({})) };
};
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`); ok ? pass++ : fail++; };

const okLogin = await login('farmer@demo.com', 'password123');
check('demo farmer login with correct password', okLogin.s === 200 && !!okLogin.b.token, `status=${okLogin.s}`);
const wrong = await login('farmer@demo.com', 'wrong-password');
check('wrong password rejected 401', wrong.s === 401, `status=${wrong.s} ${wrong.b.error || ''}`);
const ghost = await login('ghost-never-registered@example.com', 'whatever123');
check('unknown email rejected 401 (no auto-create)', ghost.s === 401, `status=${ghost.s}`);

const prisma = new PrismaClient();
const ghostRow = await prisma.user.findUnique({ where: { email: 'ghost-never-registered@example.com' } });
check('unknown login did NOT create a user row', !ghostRow, ghostRow ? 'row exists!' : 'no row');

const reg = await (await fetch(B + '/auth/register', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'Auth Check', email: 'authcheck@demo.test', password: 'secret123', role: 'FARMER', phone: '+91 90000 00001' }),
})).json();
console.log('register:', JSON.stringify(reg).slice(0, 160));
const relogin = await login('authcheck@demo.test', 'secret123');
check('registered user can log in', relogin.s === 200 && !!relogin.b.token, `status=${relogin.s}`);

const admin = await login('admin@demo.com', 'password123');
const uid = relogin.b.user?.id;
if (uid) {
  const susp = await fetch(B + '/admin/users/' + uid + '/status', {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin.b.token },
    body: JSON.stringify({ status: 'SUSPENDED' }),
  });
  console.log('suspend:', susp.status);
  const blocked = await login('authcheck@demo.test', 'secret123');
  check('suspended account cannot log in (403)', blocked.s === 403, `status=${blocked.s}`);
}

// cleanup temp user + profile
if (uid) {
  await prisma.farmerProfile.deleteMany({ where: { userId: uid } });
  await prisma.notification.deleteMany({ where: { userId: uid } });
  await prisma.user.delete({ where: { id: uid } });
  console.log('temp user cleaned');
}
const after = await prisma.user.findUnique({ where: { email: 'authcheck@demo.test' } });
check('temp user removed', !after, '');
await prisma.$disconnect();
console.log(`TOTAL ${pass + fail} | PASS ${pass} | FAIL ${fail}`);
