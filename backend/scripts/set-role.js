// Gives an existing Firebase account a staff role, from a terminal with server credentials.
// This is how the first super admin is created; after that, super admins can manage
// roles from the dashboard (Settings → Team). There is no public admin sign-up.
//
//   node scripts/set-role.js owner@example.com super_admin
//   node scripts/set-role.js staff@example.com product_manager
//   node scripts/set-role.js staff@example.com none        (removes the role)
import { admin } from '../firebaseConfig.js';
import { ROLES } from '../lib/roles.js';

const [email, role] = process.argv.slice(2);
if (!email || !role || (role !== 'none' && !ROLES[role])) {
  console.error(`Usage: node scripts/set-role.js <email> <${Object.keys(ROLES).join('|')}|none>`);
  process.exit(1);
}

try {
  const user = await admin.auth().getUserByEmail(email);
  await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role: role === 'none' ? null : role });
  await admin.auth().revokeRefreshTokens(user.uid);
  console.log(role === 'none' ? `Removed the staff role from ${email}.` : `${email} is now ${ROLES[role]}. They need to sign in again.`);
  process.exit(0);
} catch (err) {
  console.error(err.code === 'auth/user-not-found' ? `No account uses ${email}. Create it on the store's sign-up page first.` : err.message);
  process.exit(1);
}
