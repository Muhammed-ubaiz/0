// Who is calling the admin API, and what they may do. Every /api/admin request is
// checked here on the server; the dashboard's own route guards are only for display.
import { can, isRole } from './roles.js';

export function createAdminAuth({ verifyToken, adminEmails, lookupRole = async () => null }) {
  /** The staff member behind a request's sign-in token, or null. */
  async function identify(req) {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) return null;
    const decoded = await verifyToken(token).catch(() => null);
    if (!decoded) return { invalid: true };
    // Only staff accounts (signed in on the dashboard) can hold a role; a customer token never can,
    // whatever its email address.
    if (decoded.kind && decoded.kind !== 'staff') return { uid: decoded.uid, email: decoded.email ?? null, name: decoded.name ?? null, role: null };
    let role = isRole(decoded.role) ? decoded.role : null;
    // The dashboard's own role records (admins/{uid} in the store).
    if (!role) {
      const record = await lookupRole(decoded.uid).catch(() => null);
      if (record && isRole(record.role) && record.active !== false) role = record.role;
    }
    // Backward compatible: verified emails in ADMIN_EMAILS act as admins until roles are assigned.
    if (!role && decoded.email_verified && adminEmails.includes((decoded.email || '').toLowerCase())) role = 'admin';
    return { uid: decoded.uid, email: decoded.email ?? null, name: decoded.name ?? null, role };
  }

  const requireStaff = async (req, res, next) => {
    const staff = await identify(req);
    if (!staff) return res.status(401).json({ error: 'Sign-in required' });
    if (staff.invalid) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    if (!staff.role) return res.status(403).json({ error: 'This account does not have admin access.' });
    req.staff = staff;
    next();
  };

  const allow = (permission) => (req, res, next) =>
    can(req.staff?.role, permission) ? next() : res.status(403).json({ error: 'Your role does not allow this action.' });

  return { identify, requireStaff, allow };
}

/** Records an admin action. A failed log write never blocks the action itself. */
export async function audit(store, req, action, target, details = {}) {
  try {
    const at = new Date().toISOString();
    await store.create('auditLogs', `${at.replace(/[^0-9]/g, '')}-${Math.random().toString(36).slice(2, 8)}`, {
      at,
      action,
      target: String(target ?? ''),
      details,
      uid: req.staff?.uid ?? null,
      email: req.staff?.email ?? null,
      role: req.staff?.role ?? null,
      ip: req.clientIp ?? null,
    });
  } catch (err) {
    console.warn(`[Audit] Could not record ${action}: ${err.message}`);
  }
}
