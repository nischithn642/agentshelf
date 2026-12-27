import { SignJWT, jwtVerify } from 'jose';
const key = (s) => new TextEncoder().encode(s);
export const createToken = ({ userId, secret, expiresInSeconds }) => new SignJWT().setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + expiresInSeconds).sign(key(secret));
export async function readToken({ token, secret }) { try { return (await jwtVerify(token, key(secret), { algorithms: ['HS256'] })).payload.sub ?? null; } catch { return null; } }
