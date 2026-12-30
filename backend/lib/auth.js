// Who is behind a request's "Authorization: Bearer <token>" (a JWT access token from routes/auth.js).
// Tokens are the server's own 15-minute JWTs (lib/accounts/tokens.js); the account is read fresh from
// PostgreSQL on every request, so blocking an account or switching a staff member off works at once.
import 'dotenv/config';
import { createAccounts } from './accounts/service.js';
import { accessSecret } from './accounts/tokens.js';
import { getPrisma } from './prisma.js';

let accounts = null;

/** True when sign-in can work: a database and a signing secret of at least 32 characters. */
export const authConfigured = () => Boolean(process.env.DATABASE_URL && accessSecret());

/** The accounts service, or null when sign-in isn't configured. */
export function getAccounts() {
  if (!authConfigured()) return null;
  accounts ??= createAccounts({ prisma: getPrisma() });
  return accounts;
}

/**
 * The signed-in user for a bearer token, or null. Never throws.
 * Shape: { uid, kind: 'customer'|'staff', email, email_verified, name, role? (staff), accountType? (customers) }.
 */
export async function verifyToken(token) {
  if (!token) return null;
  const service = getAccounts();
  if (!service) return null;
  try {
    return await service.resolveAccessToken(token);
  } catch (err) {
    console.error('[Auth] Token check failed:', err.message);
    return null;
  }
}
