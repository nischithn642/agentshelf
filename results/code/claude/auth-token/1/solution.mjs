import { SignJWT, jwtVerify } from 'jose';

const ALGORITHM = 'HS256';
const ISSUER = process.env.JWT_ISSUER || undefined;
const AUDIENCE = process.env.JWT_AUDIENCE || undefined;
const CLOCK_TOLERANCE_SECONDS = Number(process.env.JWT_CLOCK_TOLERANCE_SECONDS) || 0;

function resolveSecret(secret) {
  const value = secret ?? process.env.JWT_SECRET;
  if (!value) throw new Error('JWT secret is required (pass `secret` or set JWT_SECRET)');
  return typeof value === 'string' ? new TextEncoder().encode(value) : value;
}

export async function createToken({ userId, secret, expiresInSeconds }) {
  if (userId === undefined || userId === null || userId === '') {
    throw new Error('userId is required');
  }
  if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
    throw new Error('expiresInSeconds must be a positive number');
  }

  const now = Math.floor(Date.now() / 1000);
  const jwt = new SignJWT({})
    .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
    .setSubject(String(userId))
    .setIssuedAt(now)
    .setExpirationTime(now + Math.floor(expiresInSeconds));

  if (ISSUER) jwt.setIssuer(ISSUER);
  if (AUDIENCE) jwt.setAudience(AUDIENCE);

  return jwt.sign(resolveSecret(secret));
}

export async function readToken({ token, secret }) {
  if (typeof token !== 'string' || token.length === 0) return null;

  try {
    const { payload } = await jwtVerify(token, resolveSecret(secret), {
      algorithms: [ALGORITHM],
      requiredClaims: ['exp', 'sub'],
      issuer: ISSUER,
      audience: AUDIENCE,
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
    });
    return payload.sub;
  } catch {
    return null;
  }
}
