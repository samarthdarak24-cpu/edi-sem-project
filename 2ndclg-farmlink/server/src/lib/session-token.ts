/**
 * Signed session tokens.
 *
 * The previous API used the raw User.id as the Bearer token. Because user ids
 * appear in many public JSON payloads, that let anyone craft a valid admin
 * session. Tokens are now HMAC-signed and expire after 24 hours.
 *
 * This is a compact in-house format (v1.<payload>.<signature>), not a JWT:
 * the API only needs an opaque, tamper-proof user reference and no third-party
 * claims are issued. The signing key comes from SESSION_SECRET (or JWT_SECRET
 * for deployments that already define it).
 */
import crypto from 'node:crypto';

const SECRET: string = process.env.SESSION_SECRET || process.env.JWT_SECRET || '';
if (!SECRET) {
  // Fail closed rather than silently falling back to a well-known key.
  throw new Error('SESSION_SECRET is not set. Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"');
}

const TTL_MS = 24 * 60 * 60 * 1000;

function sign(payload: string): string {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}

export function issueSessionToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  return `v1.${payload}.${sign(payload)}`;
}

/** Returns the user id for a valid, unexpired token; null otherwise. */
export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, payload, signature] = parts;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof decoded.uid !== 'string' || typeof decoded.iat !== 'number') return null;
    if (Date.now() - decoded.iat > TTL_MS || decoded.iat > Date.now() + 60_000) return null;
    return decoded.uid;
  } catch {
    return null;
  }
}
