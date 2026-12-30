// Accounts and sign-in sessions in PostgreSQL (Prisma).
// - Customers (retail or wholesale, fixed at sign-up) register themselves.
// - Staff are created only with `npm run create-staff`; there is no default account.
// Passwords: Argon2id (password.js). Tokens: 15-minute JWT access token plus a rotating refresh
// token whose reuse signs the device out (tokens.js).
import { isEmail } from '../orders.js';
import { isRole } from '../roles.js';
import { STAFF_PASSWORD_MIN, hashPassword, needsRehash, passwordProblem, spendVerifyTime, verifyPassword } from './password.js';
import { ACCESS_TTL_SECONDS, REFRESH_TTL_MS, hashToken, newFamilyId, newRefreshToken, signAccessToken, verifyAccessToken } from './tokens.js';

export class AuthError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const ACCOUNT_TYPES = Object.freeze(['customer', 'wholesale']);
// Five wrong passwords in a row lock the account for 15 minutes (on top of the request limits).
export const LOCK_AFTER = 5;
export const LOCK_MS = 15 * 60 * 1000;
const WRONG = 'The email or password is incorrect.';
const SESSION_ENDED = 'Your session has ended. Please sign in again.';

export const normalizeAccountEmail = (value) => String(value ?? '').trim().toLowerCase();

const lockedError = (until, at) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - at.getTime()) / 60000));
  return new AuthError(429, `Too many wrong passwords. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, 'locked');
};

export const publicCustomer = (c) => ({ id: c.id, email: c.email, name: c.name, phone: c.phone, accountType: c.accountType, emailVerified: Boolean(c.emailVerifiedAt), createdAt: c.createdAt.toISOString() });
export const publicStaff = (s) => ({ id: s.id, email: s.email, name: s.name, role: s.role });

export function createAccounts({ prisma, now = () => new Date() }) {
  const table = (kind) => (kind === 'staff' ? prisma.staffMember : prisma.customer);
  const owner = (kind) => (kind === 'staff' ? 'staffId' : 'customerId');
  const present = (kind, account) => (kind === 'staff' ? publicStaff(account) : publicCustomer(account));

  /** A new refresh token row (same family when rotating) and a fresh access token. */
  async function issue(kind, account, { familyId = newFamilyId(), expiresAt, ip, userAgent } = {}, db = prisma) {
    const { token, hash } = newRefreshToken();
    const row = await db.refreshToken.create({
      data: {
        tokenHash: hash,
        familyId,
        [owner(kind)]: account.id,
        expiresAt: expiresAt ?? new Date(now().getTime() + REFRESH_TTL_MS[kind]),
        ip: ip ? String(ip).slice(0, 64) : null,
        userAgent: userAgent ? String(userAgent).slice(0, 300) : null,
      },
    });
    return {
      row,
      session: { accessToken: signAccessToken({ id: account.id, kind, tokenVersion: account.tokenVersion }), expiresIn: ACCESS_TTL_SECONDS, refreshToken: token, refreshExpiresAt: row.expiresAt },
    };
  }

  const revokeFamily = (familyId, at = now()) => prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: at } });

  return {
    /** Customer sign-up (retail or wholesale). Doesn't sign the person in: they sign in next. */
    async register({ accountType = 'customer', email, password, name, phone } = {}) {
      if (!ACCOUNT_TYPES.includes(accountType)) throw new AuthError(400, 'Choose a retail or a wholesale account.', 'invalid');
      const address = normalizeAccountEmail(email);
      if (!isEmail(address)) throw new AuthError(400, 'Enter a valid email address.', 'invalid');
      const fullName = typeof name === 'string' ? name.trim() : '';
      if (!fullName || fullName.length > 100) throw new AuthError(400, 'Enter your name (up to 100 characters).', 'invalid');
      const tel = typeof phone === 'string' ? phone.trim() : '';
      if (tel.length > 30 || (tel && !/^[+\d][\d\s()-]{5,}$/.test(tel))) throw new AuthError(400, 'Enter a valid phone number.', 'invalid');
      const problem = passwordProblem(password, { email: address });
      if (problem) throw new AuthError(400, problem, 'weak_password');
      const passwordHash = await hashPassword(password);
      try {
        const customer = await prisma.customer.create({ data: { email: address, passwordHash, accountType, name: fullName, phone: tel } });
        return publicCustomer(customer);
      } catch (err) {
        if (err?.code === 'P2002') throw new AuthError(409, 'An account with this email already exists. Please sign in instead.', 'email_taken');
        throw err;
      }
    },

    /** Email and password sign-in. kind: 'customer' or 'staff'; accountType: the page used (customers). */
    async login({ kind, accountType, email, password, ip, userAgent } = {}) {
      const address = normalizeAccountEmail(email);
      if (!isEmail(address) || typeof password !== 'string' || !password) throw new AuthError(400, 'Enter your email and password.', 'invalid');
      const account = await table(kind).findUnique({ where: { email: address } });
      const at = now();
      if (!account) {
        await spendVerifyTime(password);
        throw new AuthError(401, WRONG, 'invalid_credentials');
      }
      if (account.lockedUntil && account.lockedUntil > at) {
        await spendVerifyTime(password);
        throw lockedError(account.lockedUntil, at);
      }
      if (!(await verifyPassword(account.passwordHash, password))) {
        const counted = await table(kind).update({ where: { id: account.id }, data: { failedLogins: { increment: 1 } } });
        if (counted.failedLogins >= LOCK_AFTER) {
          const until = new Date(at.getTime() + LOCK_MS);
          await table(kind).update({ where: { id: account.id }, data: { failedLogins: 0, lockedUntil: until } });
          throw lockedError(until, at);
        }
        throw new AuthError(401, WRONG, 'invalid_credentials');
      }
      // The password was right: only now say why the account can't sign in.
      if (kind === 'staff' && !account.active) throw new AuthError(403, 'This staff account is switched off. Please ask an admin.', 'disabled');
      if (kind === 'customer' && account.blocked) throw new AuthError(403, 'This account has been blocked. Please contact us.', 'blocked');
      if (kind === 'customer' && accountType && account.accountType !== accountType) {
        throw new AuthError(403, account.accountType === 'wholesale' ? 'This is a wholesale account. Please sign in on the wholesale page.' : 'This is a retail account. Please sign in on the customer sign-in page.', 'wrong_portal');
      }
      const data = { failedLogins: 0, lockedUntil: null, lastLoginAt: at };
      if (needsRehash(account.passwordHash)) data.passwordHash = await hashPassword(password);
      const saved = await table(kind).update({ where: { id: account.id }, data });
      const { session } = await issue(kind, saved, { ip, userAgent });
      return { ...session, account: present(kind, saved) };
    },

    /** Swaps a refresh token for a new one plus a new access token. A replaced token used again ends the whole sign-in. */
    async refresh({ kind, token, ip, userAgent } = {}) {
      if (typeof token !== 'string' || !token || token.length > 200) throw new AuthError(401, SESSION_ENDED, 'session_ended');
      const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { customer: true, staff: true } });
      const account = kind === 'staff' ? row?.staff : row?.customer;
      if (!row || !account) throw new AuthError(401, SESSION_ENDED, 'session_ended');
      const at = now();
      if (row.revokedAt) {
        // Already swapped: someone is using an old copy. End this sign-in on every device.
        if (row.replacedById) await revokeFamily(row.familyId, at);
        throw new AuthError(401, SESSION_ENDED, 'session_ended');
      }
      if (row.expiresAt <= at) throw new AuthError(401, SESSION_ENDED, 'session_ended');
      if (kind === 'staff' ? !account.active : account.blocked) {
        await revokeFamily(row.familyId, at);
        throw new AuthError(403, kind === 'staff' ? 'This staff account is switched off.' : 'This account has been blocked. Please contact us.', kind === 'staff' ? 'disabled' : 'blocked');
      }
      let result;
      try {
        result = await prisma.$transaction(async (tx) => {
          // Staff sign-ins keep their first expiry (12 hours in all); customers' slide forward.
          const next = await issue(kind, account, { familyId: row.familyId, expiresAt: kind === 'staff' ? row.expiresAt : undefined, ip, userAgent }, tx);
          const { count } = await tx.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: at, replacedById: next.row.id } });
          if (count !== 1) throw new AuthError(401, SESSION_ENDED, 'reused');
          return next.session;
        });
      } catch (err) {
        // Two uses of the same token at the same moment: treated like reuse.
        if (err instanceof AuthError && err.code === 'reused') {
          await revokeFamily(row.familyId, at);
          throw new AuthError(401, SESSION_ENDED, 'session_ended');
        }
        throw err;
      }
      return { ...result, account: present(kind, account) };
    },

    /** Ends the sign-in this refresh token belongs to (this device). Always succeeds. */
    async logout({ token } = {}) {
      if (typeof token !== 'string' || !token || token.length > 200) return;
      const row = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
      if (row) await revokeFamily(row.familyId);
    },

    /** Signs an account out on every device at once (password change, blocking, staff switched off). */
    async revokeAll({ kind, id }) {
      await prisma.$transaction([
        table(kind).update({ where: { id }, data: { tokenVersion: { increment: 1 } } }),
        prisma.refreshToken.updateMany({ where: { [owner(kind)]: id, revokedAt: null }, data: { revokedAt: now() } }),
      ]);
    },

    /**
     * The person behind an access token, read fresh from the database, or null. The shape is the
     * one server.js and lib/adminAuth.js use: { uid, kind, email, email_verified, name, role?, accountType? }.
     */
    async resolveAccessToken(token) {
      const claims = verifyAccessToken(token);
      if (!claims) return null;
      if (claims.kind === 'staff') {
        const staff = await prisma.staffMember.findUnique({ where: { id: claims.sub } });
        if (!staff || !staff.active || staff.tokenVersion !== claims.ver) return null;
        return { uid: staff.id, kind: 'staff', email: staff.email, email_verified: true, name: staff.name, role: staff.role };
      }
      const customer = await prisma.customer.findUnique({ where: { id: claims.sub } });
      if (!customer || customer.blocked || customer.tokenVersion !== claims.ver) return null;
      return { uid: customer.id, kind: 'customer', accountType: customer.accountType, email: customer.email, email_verified: Boolean(customer.emailVerifiedAt), name: customer.name };
    },

    /** The account shown to its owner (GET /api/auth/me). */
    async account(kind, id) {
      const record = await table(kind).findUnique({ where: { id } });
      return record ? present(kind, record) : null;
    },

    /** A dashboard user. Only for scripts/create-staff.mjs: there is no web sign-up for staff. */
    async createStaff({ email, name = '', role, password } = {}) {
      const address = normalizeAccountEmail(email);
      if (!isEmail(address)) throw new AuthError(400, 'Enter a valid email address.', 'invalid');
      if (!isRole(role)) throw new AuthError(400, 'Choose a role: admin, product_manager or order_manager.', 'invalid');
      const fullName = String(name ?? '').trim();
      if (fullName.length > 100) throw new AuthError(400, 'Use up to 100 characters for the name.', 'invalid');
      const problem = passwordProblem(password, { email: address, min: STAFF_PASSWORD_MIN });
      if (problem) throw new AuthError(400, problem, 'weak_password');
      try {
        const staff = await prisma.staffMember.create({ data: { email: address, name: fullName, role, passwordHash: await hashPassword(password) } });
        return publicStaff(staff);
      } catch (err) {
        if (err?.code === 'P2002') throw new AuthError(409, 'A staff member with this email already exists.', 'email_taken');
        throw err;
      }
    },

    /** Deletes sign-in records that can no longer be used (expired, or ended over 30 days ago). */
    async pruneSessions() {
      const at = now();
      const { count } = await prisma.refreshToken.deleteMany({ where: { OR: [{ expiresAt: { lt: at } }, { revokedAt: { lt: new Date(at.getTime() - 30 * 24 * 60 * 60 * 1000) } }] } });
      return count;
    },
  };
}
