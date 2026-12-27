import * as OTPAuth from 'otpauth';
export const createSecret = () => new OTPAuth.Secret({ size: 20 }).base32;
export const getUri = ({ secret, email, issuer }) => new OTPAuth.TOTP({ issuer, label: email, secret }).toString();
export const checkCode = ({ secret, code }) => new OTPAuth.TOTP({ secret }).validate({ token: code, window: 1 }) !== null;
