import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Settings compatible with Google Authenticator and most other apps.
const DIGITS = 6;
const PERIOD = 30; // seconds
const ALGORITHM = 'SHA1';
const SECRET_BYTES = 20; // 160 bits, as recommended by RFC 4226
// Accept codes from adjacent time steps to tolerate clock drift.
const WINDOW = Number.parseInt(process.env.TOTP_WINDOW ?? '1', 10) || 0;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
  if (clean.length === 0) throw new Error('Secret is empty');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Secret is not valid Base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function hotp(key, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac(ALGORITHM.toLowerCase(), key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

export function createSecret() {
  return base32Encode(randomBytes(SECRET_BYTES));
}

export function getUri({ secret, email, issuer = process.env.TOTP_ISSUER }) {
  if (!secret) throw new Error('secret is required');
  if (!email) throw new Error('email is required');
  // Validate the secret up front so we never render a broken QR code.
  base32Decode(secret);

  const label = issuer
    ? `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`
    : encodeURIComponent(email);
  const params = new URLSearchParams({
    secret: String(secret).toUpperCase().replace(/[\s=-]/g, ''),
    algorithm: ALGORITHM,
    digits: String(DIGITS),
    period: String(PERIOD),
  });
  if (issuer) params.set('issuer', issuer);
  // URLSearchParams encodes spaces as '+', which some apps show literally.
  return `otpauth://totp/${label}?${params.toString().replace(/\+/g, '%20')}`;
}

export function checkCode({ secret, code }) {
  if (typeof secret !== 'string' && !(secret instanceof String)) return false;
  if (code === undefined || code === null) return false;
  const given = String(code).replace(/\s/g, '');
  if (!/^\d+$/.test(given) || given.length !== DIGITS) return false;

  let key;
  try {
    key = base32Decode(secret);
  } catch {
    return false;
  }

  const counter = Math.floor(Date.now() / 1000 / PERIOD);
  const givenBuf = Buffer.from(given);
  let ok = false;
  // Check every step without exiting early so timing does not reveal which matched.
  for (let i = -WINDOW; i <= WINDOW; i++) {
    if (counter + i < 0) continue;
    const expected = Buffer.from(hotp(key, counter + i));
    if (timingSafeEqual(expected, givenBuf)) ok = true;
  }
  return ok;
}
