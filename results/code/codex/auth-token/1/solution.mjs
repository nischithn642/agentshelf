import { SignJWT, jwtVerify } from 'jose';

function signingKey(secret) {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new TypeError('A non-empty JWT secret is required.');
  }
  return new TextEncoder().encode(secret);
}

function validUserId(userId) {
  return (typeof userId === 'string' && userId.length > 0)
    || (typeof userId === 'number' && Number.isSafeInteger(userId));
}

export async function createToken({
  userId,
  secret = process.env.JWT_SECRET,
  expiresInSeconds = Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 3600),
}) {
  const key = signingKey(secret);
  if (!validUserId(userId)) {
    throw new TypeError('userId must be a non-empty string or a safe integer.');
  }
  if (typeof expiresInSeconds !== 'number' || !Number.isFinite(expiresInSeconds)) {
    throw new TypeError('expiresInSeconds must be a finite number.');
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + expiresInSeconds;
  if (!Number.isFinite(expiresAt) || Math.abs(expiresAt) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Expiration is outside the supported range.');
  }

  return new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(key);
}

export async function readToken({ token, secret = process.env.JWT_SECRET } = {}) {
  try {
    if (typeof token !== 'string') return null;
    const segments = token.split('.');
    if (segments.length !== 3 || segments.some(segment =>
      !/^[A-Za-z0-9_-]+$/.test(segment)
      || Buffer.from(segment, 'base64url').toString('base64url') !== segment
    )) return null;

    const { payload } = await jwtVerify(token, signingKey(secret), {
      algorithms: ['HS256'],
      typ: 'JWT',
      requiredClaims: ['exp', 'userId'],
    });
    return validUserId(payload.userId) ? payload.userId : null;
  } catch {
    return null;
  }
}
