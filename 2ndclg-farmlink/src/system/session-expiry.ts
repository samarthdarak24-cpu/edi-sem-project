// ---------------------------------------------------------------------------
// Session expiry — one place that decides what happens when the API rejects us.
//
// There are two HTTP layers in this app (api-client.ts and http.ts) and each
// had its own, different, 401 behaviour. Between them they produced a state
// where an invalid token caused an endless stream of 401s with no way out:
//
//   * api-client cleared the token but skipped the redirect for /auth/me, so a
//     dead session on a dashboard just kept failing instead of sending the user
//     back to sign in;
//   * http.ts cleared nothing at all, so every page kept retrying with the same
//     dead token — which is why /api/logistics/shipments could 401 over and
//     over on a single page view;
//   * http.ts also cached the token in a module variable, so even after
//     localStorage was cleared it kept sending the old value.
//
// Both layers now funnel through here.
// ---------------------------------------------------------------------------

/** Every key any part of the app uses to remember a signed-in user. */
const SESSION_KEYS = [
  'kisanexus_token', // written by api-client login()
  'kisanexus_user',
  'kn_token', // written by http.ts setAuthToken()
  'kn_user', // read FIRST by session.ts getSessionUser()
  'kn_role',
  'kn_ephemeral', // marker: session must not survive a browser restart
];

/** Wipe the whole session. Safe to call when nothing is stored. */
export function clearSession(): void {
  try {
    for (const k of SESSION_KEYS) localStorage.removeItem(k);
    sessionStorage.removeItem('kn_ephemeral');
  } catch {
    /* private mode / storage disabled — nothing to clear */
  }
}

/**
 * "Remember me" unchecked stores a marker in BOTH storages. sessionStorage is
 * cleared when the browser closes, localStorage is not, so after a restart the
 * marker is present in one and missing from the other. Detect that, wipe the
 * stale session and report it as gone.
 */
export function isEphemeralSessionExpired(): boolean {
  try {
    const persistent = localStorage.getItem('kn_ephemeral');
    if (!persistent) return false;
    if (sessionStorage.getItem('kn_ephemeral')) return false;
    clearSession();
    return true;
  } catch {
    return false;
  }
}

/** Route prefixes that require a signed-in user (mirrors RoleRoute's sections). */
const PROTECTED_PREFIX = /^\/(farmer|fpo|buyer|admin)(\/|$)/;

/**
 * The API rejected our credentials.
 *
 * Always drop the dead session. Only navigate when the user is actually
 * standing on a page that requires a session — redirecting on public pages
 * would be wrong (a 401 on the landing page just means "nobody is signed in
 * yet") and reloading /login from /login is what caused a redirect loop.
 */
export function handleUnauthorized(): void {
  clearSession();
  if (typeof window === 'undefined') return;
  const { pathname } = window.location;
  if (pathname === '/login') return;
  if (PROTECTED_PREFIX.test(pathname)) window.location.href = '/login';
}
