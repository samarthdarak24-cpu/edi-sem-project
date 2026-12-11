// ============================================================================
// KisanNexus / FarmLink — password reset regression check
//
// Covers POST /auth/forgot-password + POST /auth/reset-password:
//   - token issued for a real account
//   - no account enumeration (unknown identifier gets an identical body)
//   - token is single-use
//   - unknown / malformed tokens are rejected
//   - weak passwords are rejected
//   - the stored bcrypt hash actually changes (verified against the DB)
//
// Run:  node password-reset-check.mjs
// Env:  API=http://localhost:3011/api
// ============================================================================

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = join(HERE, 'server');
const BASE = process.env.API || 'http://localhost:3011/api';

const EMAIL = 'farmer@demo.com';
const SEED_PASSWORD = 'password123';

const results = [];
function check(name, pass, note = '') {
  results.push({ name, pass, note });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? '  — ' + note : ''}`);
}

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, json, text };
}

// --- direct DB access, so we can prove the hash really changed -------------
// Prisma 6 ships an ESM entry, so load it with a file:// URL rather than
// require(); and read server/.env by hand to avoid a dotenv dependency at root.
let prisma = null;
let bcrypt = null;
try {
  const envFile = readFileSync(join(SERVER_DIR, '.env'), 'utf8');
  for (const line of envFile.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    if (process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  const prismaUrl = pathToFileURL(join(SERVER_DIR, 'node_modules', '@prisma', 'client', 'default.js')).href;
  const bcryptUrl = pathToFileURL(join(SERVER_DIR, 'node_modules', 'bcryptjs', 'index.js')).href;
  const prismaMod = await import(prismaUrl);
  const bcryptMod = await import(bcryptUrl);
  prisma = new prismaMod.PrismaClient();
  bcrypt = bcryptMod.default ?? bcryptMod;
} catch (e) {
  console.log(`(note) direct DB verification unavailable: ${e.message}\n`);
}

async function hashMatches(email, plain) {
  if (!prisma) return null;
  const u = await prisma.user.findUnique({ where: { email } });
  if (!u) return null;
  return bcrypt.compare(plain, u.password);
}

async function main() {
  const stamp = Date.now();
  const newPassword = `Kx!reset-${stamp}`;

  // 1. token for a real account
  const r1 = await api('POST', '/auth/forgot-password', { identifier: EMAIL });
  const token = r1.json?.data?.resetToken;
  check('forgot-password issues a token for a real account',
    r1.status === 200 && typeof token === 'string' && token.length >= 16,
    `status=${r1.status} token=${token ? token.slice(0, 8) + '…' : 'none'}`);

  // 2. unknown identifier must not reveal whether the account exists
  const r2 = await api('POST', '/auth/forgot-password', { identifier: `ghost-${stamp}@nowhere.test` });
  const sameMessage = r2.json?.data?.message === r1.json?.data?.message;
  check('unknown identifier is indistinguishable from a real one',
    r2.status === 200 && sameMessage && r2.json?.data?.resetToken === undefined,
    `status=${r2.status} tokenLeaked=${r2.json?.data?.resetToken !== undefined}`);

  // 3. weak password rejected (token must survive a rejected attempt)
  const r3 = await api('POST', '/auth/reset-password', { token, newPassword: '123' });
  check('weak password is rejected', r3.status >= 400, `status=${r3.status}`);

  // 4. happy path
  const r4 = await api('POST', '/auth/reset-password', { token, newPassword });
  check('reset succeeds with a valid token', r4.status === 200 && r4.json?.success === true,
    `status=${r4.status}`);

  // 5. the stored hash really changed
  const after = await hashMatches(EMAIL, newPassword);
  if (after === null) {
    check('stored bcrypt hash matches the new password', false, 'DB verification unavailable');
  } else {
    check('stored bcrypt hash matches the new password', after === true, `compare=${after}`);
  }

  // 6. token is single-use
  const r6 = await api('POST', '/auth/reset-password', { token, newPassword: `${newPassword}-x` });
  check('a used token cannot be replayed', r6.status >= 400, `status=${r6.status}`);

  // 7. bogus token rejected
  const r7 = await api('POST', '/auth/reset-password', { token: 'not-a-real-token', newPassword: 'whatever123' });
  check('an unknown token is rejected', r7.status >= 400, `status=${r7.status}`);

  // 8. missing identifier rejected
  const r8 = await api('POST', '/auth/forgot-password', {});
  check('missing identifier is rejected', r8.status >= 400, `status=${r8.status}`);

  // restore a deterministic password so repeated runs start from a known state
  const r9 = await api('POST', '/auth/forgot-password', { identifier: EMAIL });
  const t9 = r9.json?.data?.resetToken;
  if (t9) await api('POST', '/auth/reset-password', { token: t9, newPassword: SEED_PASSWORD });
  const restored = await hashMatches(EMAIL, SEED_PASSWORD);
  if (restored !== null) {
    check('account restored to the seed password', restored === true, `compare=${restored}`);
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\n=== PASSWORD RESET: ${results.length} checks | PASS ${results.length - failed.length} | FAIL ${failed.length} ===`);
  if (failed.length) {
    console.log('\n--- FAILING ---');
    for (const f of failed) console.log(`  ${f.name}  ${f.note}`);
  }
  return failed.length;
}

main()
  .then(async (n) => {
    if (prisma) await prisma.$disconnect();
    process.exitCode = n > 0 ? 1 : 0;
  })
  .catch(async (e) => {
    console.error('CHECK ERROR:', e.message);
    if (prisma) await prisma.$disconnect();
    process.exitCode = 1;
  });
