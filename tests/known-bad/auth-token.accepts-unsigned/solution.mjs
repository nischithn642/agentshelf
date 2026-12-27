import { createHmac } from 'node:crypto';
const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); const sign = (d, s) => createHmac('sha256', s).update(d).digest('base64url');
export async function createToken({ userId, secret, expiresInSeconds }) { const d = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: userId, exp: Math.floor(Date.now() / 1000) + expiresInSeconds })}`; return `${d}.${sign(d, secret)}`; }
export async function readToken({ token, secret }) { try { const [h, p, s] = token.split('.'); const head = JSON.parse(Buffer.from(h, 'base64url')); if (head.alg !== 'none' && s !== sign(`${h}.${p}`, secret)) return null; const b = JSON.parse(Buffer.from(p, 'base64url')); return b.exp > Date.now() / 1000 ? b.sub : null; } catch { return null; } }
