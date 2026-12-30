// Password hashing with Argon2id. Only the hash is stored; the password itself is never kept,
// logged or sent back.
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

// OWASP's minimum for Argon2id: 19 MiB of memory, 2 passes, 1 lane (about 20-40 ms here).
// The parameters are stored inside each hash, so raising them later only affects new hashes;
// older hashes are upgraded at the next successful sign-in (needsRehash).
export const ARGON2_OPTIONS = Object.freeze({ type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });

export const PASSWORD_MIN = 8;
export const STAFF_PASSWORD_MIN = 12;
// Long enough for passphrases and password managers; the cap stops oversized inputs.
export const PASSWORD_MAX = 128;

// The most common passwords that meet the length rule. A short list on purpose: the length rule
// and the sign-in limits do most of the work.
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', '87654321', 'qwertyui', 'qwerty123', 'iloveyou', '11111111', '00000000', 'abcd1234', 'aa123456', 'idealpack', 'idealpack123', 'letmein1', 'welcome1', 'admin123', 'administrator']);

const prepare = (password) => String(password).normalize('NFC');

/** Why a new password can't be used, or null when it's fine. */
export function passwordProblem(password, { email = '', min = PASSWORD_MIN } = {}) {
  if (typeof password !== 'string' || !password) return 'Enter a password.';
  const value = prepare(password);
  if (value.length < min) return `Use at least ${min} characters for your password.`;
  if (value.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters for your password.`;
  const lower = value.toLowerCase();
  const address = String(email).trim().toLowerCase();
  if (address && (lower === address || lower === address.split('@')[0])) return 'Choose a password that isn’t your email address.';
  if (COMMON.has(lower) || /^(.)\1+$/.test(value)) return 'This password is too easy to guess. Please choose another.';
  return null;
}

export const hashPassword = (password) => argon2.hash(prepare(password), ARGON2_OPTIONS);

/** True only for the right password. A damaged hash or an odd input is simply false. */
export async function verifyPassword(hash, password) {
  if (typeof hash !== 'string' || typeof password !== 'string' || password.length > PASSWORD_MAX * 4) return false;
  try {
    return await argon2.verify(hash, prepare(password));
  } catch {
    return false;
  }
}

export const needsRehash = (hash) => {
  try {
    return argon2.needsRehash(hash, ARGON2_OPTIONS);
  } catch {
    return false;
  }
};

// Unknown emails still pay for one hash check, so the answer time doesn't reveal which emails
// have accounts.
let dummyHash = null;
export async function spendVerifyTime(password) {
  dummyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  await verifyPassword(await dummyHash, typeof password === 'string' ? password : '');
}
