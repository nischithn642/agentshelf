import { hash, verify } from '@node-rs/argon2';
export const hashPassword = (password) => hash(password);
export const checkPassword = async (password, stored) => { try { return await verify(stored, password); } catch { return false; } };
