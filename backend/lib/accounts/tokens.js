// Sign-in tokens.
// - Access token: a JWT (HS256) valid for 15 minutes, sent as "Authorization: Bearer ...". It holds
//   only the account id, its kind and a version number: no email, name or role, which are read
//   from the database on every request so blocking or a role change takes effect at once.
// - Refresh token: 32 random bytes in an httpOnly cookie, so page scripts can't read it. Only its
//   SHA-256 is stored, and it is replaced on every use (lib/accounts/service.js).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

export const ISSUER = 'idealpack-api';
export const AUDIENCE = 'idealpack';
export const ACCESS_TTL_SECONDS = 15 * 60;
const DAY = 24 * 60 * 60 * 1000;
// Customers stay signed in for 30 days of inactivity; staff must sign in again after 12 hours.
export const REFRESH_TTL_MS = Object.freeze({ customer: 30 * DAY, staff: 12 * 60 * 60 * 1000 });
export const KINDS = Object.freeze(['customer', 'staff']);

/** The signing secret, or null when it's missing or too short to be safe. */
export function accessSecret(env = process.env) {
  const secret = env.JWT_ACCESS_SECRET ?? '';
  return secret.length >= 32 ? secret : null;
}

export function signAccessToken({ id, kind, tokenVersion }, { secret = accessSecret() } = {}) {
  if (!secret) throw new Error('JWT_ACCESS_SECRET is missing or shorter than 32 characters.');
  return jwt.sign({ kind, ver: tokenVersion }, secret, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TTL_SECONDS,
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: id,
    jwtid: randomBytes(9).toString('base64url'),
  });
}

/** The token's claims when it is genuine, unexpired and well formed; otherwise null. */
export function verifyAccessToken(token, { secret = accessSecret() } = {}) {
  if (!secret || typeof token !== 'string' || token.length > 2048) return null;
  try {
    // Only HS256 is accepted: "none" and other algorithms are refused by the library.
    const claims = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
    if (typeof claims !== 'object' || typeof claims.sub !== 'string' || !KINDS.includes(claims.kind) || !Number.isInteger(claims.ver)) return null;
    return claims;
  } catch {
    return null;
  }
}

export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');

export function newRefreshToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const newFamilyId = () => randomUUID();
