// Gives an EXISTING Firebase account a dashboard role, on the server, with the Firebase
// Admin SDK. It never creates users. It needs server credentials (backend/serviceAccountKey.json
// or GOOGLE_APPLICATION_CREDENTIALS), which never go near the website's code.
//
// It writes the role in both places that check it:
//   - Firestore admins/{uid}: read by firestore.rules, storage.rules and the dashboard
//   - the account's custom claim `role`: read by the Express backend API
//
//   npm run provision-admin -- idealpack@admin.com          (first admin: role "admin")
//   node scripts/set-role.js staff@example.com product_manager
//   node scripts/set-role.js staff@example.com none          (removes access)
import { admin, hasCredentials } from '../firebaseConfig.js';
import { ROLES } from '../lib/roles.js';

const [email, role = 'admin'] = process.argv.slice(2);
if (!email || (role !== 'none' && !ROLES[role])) {
  console.error(`Usage: node scripts/set-role.js <email> [${Object.keys(ROLES).join('|')}|none]`);
  process.exit(1);
}
if (!hasCredentials && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('This needs server credentials: save the service account key as backend/serviceAccountKey.json');
  console.error('(Firebase console → Project settings → Service accounts → Generate new private key).');
  process.exit(1);
}

try {
  // Looked up by email on the server, so the record always uses the account's real UID.
  const user = await admin.auth().getUserByEmail(email);
  const record = admin.firestore().collection('admins').doc(user.uid);
  if (role === 'none') {
    await record.delete();
    await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role: null });
  } else {
    await record.set({ role, email: user.email, active: true, updatedAt: new Date().toISOString(), updatedBy: 'server:set-role' }, { merge: true });
    await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), role });
  }
  console.log(role === 'none' ? `Removed dashboard access from ${email} (${user.uid}).` : `${email} (${user.uid}) is now ${ROLES[role]}. Refresh the admin login page.`);
  process.exit(0);
} catch (err) {
  console.error(err.code === 'auth/user-not-found' ? `No account uses ${email}. This script never creates accounts.` : err.message);
  process.exit(1);
}
