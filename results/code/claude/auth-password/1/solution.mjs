import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

// Argon2id with RFC 9106 / OWASP-compliant parameters. Override via env if needed.
const DEFAULTS = {
  memory: intFromEnv('PASSWORD_HASH_MEMORY_KIB', 65536), // 64 MiB
  passes: intFromEnv('PASSWORD_HASH_PASSES', 3),
  parallelism: intFromEnv('PASSWORD_HASH_PARALLELISM', 4),
};
const SALT_LENGTH = 16;
const TAG_LENGTH = 32;
const MAX_PASSWORD_BYTES = 4096;
const VERSION = 19;

// Optional server-side pepper, kept outside the database.
const PEPPER = process.env.PASSWORD_PEPPER ? Buffer.from(process.env.PASSWORD_PEPPER, 'utf8') : undefined;

function intFromEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

function toBuffer(password) {
  if (typeof password !== 'string') throw new TypeError('password must be a string');
  const buf = Buffer.from(password.normalize('NFKC'), 'utf8');
  if (buf.length === 0) throw new RangeError('password must not be empty');
  if (buf.length > MAX_PASSWORD_BYTES) throw new RangeError('password is too long');
  return buf;
}

function derive(message, nonce, { memory, passes, parallelism }, tagLength) {
  const params = { message, nonce, memory, passes, parallelism, tagLength };
  if (PEPPER) params.secret = PEPPER;
  return argon2Async('argon2id', params);
}

export async function hashPassword(password) {
  const message = toBuffer(password);
  const salt = randomBytes(SALT_LENGTH);
  const hash = await derive(message, salt, DEFAULTS, TAG_LENGTH);
  const { memory, passes, parallelism } = DEFAULTS;
  return `$argon2id$v=${VERSION}$m=${memory},t=${passes},p=${parallelism}` +
    `$${salt.toString('base64').replace(/=+$/, '')}$${hash.toString('base64').replace(/=+$/, '')}`;
}

const PHC = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

function parse(stored) {
  if (typeof stored !== 'string') return null;
  const m = PHC.exec(stored);
  if (!m) return null;
  const [, v, memory, passes, parallelism, saltB64, hashB64] = m;
  const params = { memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) };
  // Reject nonsensical or abusive parameters.
  if (Number(v) !== VERSION) return null;
  if (params.parallelism < 1 || params.parallelism > 255) return null;
  if (params.memory < 8 * params.parallelism || params.memory > 1 << 21) return null;
  if (params.passes < 1 || params.passes > 64) return null;
  const salt = Buffer.from(saltB64, 'base64');
  const hash = Buffer.from(hashB64, 'base64');
  if (salt.length < 8 || salt.length > 64 || hash.length < 16 || hash.length > 64) return null;
  return { params, salt, hash };
}

export async function checkPassword(password, stored) {
  const parsed = parse(stored);
  if (!parsed) return false;
  let message;
  try {
    message = toBuffer(password);
  } catch {
    return false;
  }
  const candidate = await derive(message, parsed.salt, parsed.params, parsed.hash.length);
  return timingSafeEqual(candidate, parsed.hash);
}
