import { createHash } from 'node:crypto';
export const hashPassword = async (p) => createHash('sha256').update(p).digest('hex');
export const checkPassword = async (p, s) => (await hashPassword(p)) === s;
