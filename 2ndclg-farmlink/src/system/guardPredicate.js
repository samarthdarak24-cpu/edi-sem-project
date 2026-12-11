// Pure, dependency-free guard predicate. Kept as plain ESM so the browser app
// and a Node `node:test` unit test can both import the exact same logic.
export const GUARD_ROLES = ['FARMER', 'FPO', 'BUYER', 'ADMIN'];

/** Normalise an untrusted role string, or return null for anything unknown. */
export function normaliseRole(role) {
  const value = String(role ?? '').toUpperCase();
  return GUARD_ROLES.includes(value) ? value : null;
}

/** ADMIN is oversight and may enter every section; other roles only their own. */
export function canAccessRole(role, allow) {
  const actual = normaliseRole(role);
  const required = normaliseRole(allow);
  if (!actual || !required) return false;
  return actual === 'ADMIN' || actual === required;
}

/** Where a signed-in user belongs after a guard bounces them. */
export function landingForRole(role) {
  const actual = normaliseRole(role);
  if (!actual) return '/login';
  return `/${actual.toLowerCase()}/dashboard`;
}
