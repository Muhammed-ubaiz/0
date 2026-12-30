// Creates a dashboard user (staff member) in PostgreSQL. Run from backend/ in a terminal:
//   npm run create-staff
// It asks for the email, name, role and password. The password is typed hidden, twice, and is
// never accepted as a command-line argument (those end up in shell history). Only the Argon2id
// hash is stored. There is no default account: the first admin is created this way.
import readline from 'node:readline';
import { AuthError, createAccounts } from '../lib/accounts/service.js';
import { STAFF_PASSWORD_MIN } from '../lib/accounts/password.js';
import { ROLES } from '../lib/roles.js';
import { disconnectPrisma, getPrisma } from '../lib/prisma.js';

if (!process.stdin.isTTY) {
  console.error('Run this in an interactive terminal: it asks for the password with hidden typing.');
  process.exit(1);
}
const prisma = getPrisma();
if (!prisma) {
  console.error('DATABASE_URL is not set in backend/.env.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
let hidden = false;
// While hidden, nothing typed is echoed.
const write = rl._writeToOutput.bind(rl);
rl._writeToOutput = (text) => {
  if (!hidden || /^(\r?\n|\r)$/.test(text)) write(text);
};
const ask = (question) => new Promise((resolve) => rl.question(question, resolve));
const askHidden = async (question) => {
  process.stdout.write(question);
  hidden = true;
  const answer = await ask('');
  hidden = false;
  return answer;
};

try {
  console.log('Create a dashboard user. Roles: ' + Object.keys(ROLES).join(', '));
  const email = (await ask('Email: ')).trim();
  const name = (await ask('Name: ')).trim();
  const role = (await ask('Role [admin]: ')).trim() || 'admin';
  const password = await askHidden(`Password (at least ${STAFF_PASSWORD_MIN} characters): `);
  const again = await askHidden('Repeat the password: ');
  if (password !== again) throw new AuthError(400, 'The two passwords are different. Nothing was created.');
  const staff = await createAccounts({ prisma }).createStaff({ email, name, role, password });
  console.log(`Created ${staff.role} ${staff.email}. They can now sign in to the dashboard.`);
} catch (err) {
  console.error(err instanceof AuthError ? err.message : `Could not create the account: ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await disconnectPrisma();
}
