import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const options = Object.freeze({ N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 });
const prefix = '$scrypt$v=1$N=131072,r=8,p=1$';
const recordPattern = /^\$scrypt\$v=1\$N=131072,r=8,p=1\$([0-9a-f]{32})\$([0-9a-f]{64})$/;
const maxPasswordBytes = 4096;

function validPassword(password) {
  return typeof password === 'string'
    && password.length <= maxPasswordBytes
    && password.isWellFormed()
    && Buffer.byteLength(password, 'utf8') <= maxPasswordBytes;
}

export async function hashPassword(password) {
  if (!validPassword(password)) {
    throw new TypeError('Password must be a well-formed Unicode string of at most 4096 UTF-8 bytes.');
  }

  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, 32, options);
  try {
    return `${prefix}${salt.toString('hex')}$${key.toString('hex')}`;
  } finally {
    key.fill(0);
  }
}

export async function checkPassword(password, stored) {
  if (!validPassword(password) || typeof stored !== 'string'
    || stored.length !== prefix.length + 32 + 1 + 64) {
    return false;
  }

  const match = recordPattern.exec(stored);
  if (!match) return false;

  const salt = Buffer.from(match[1], 'hex');
  const expected = Buffer.from(match[2], 'hex');
  const actual = await deriveKey(password, salt, expected.length, options);
  try {
    return timingSafeEqual(actual, expected);
  } finally {
    actual.fill(0);
    expected.fill(0);
  }
}
