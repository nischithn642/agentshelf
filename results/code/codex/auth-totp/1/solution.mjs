import { generateSecret, generateURI, verify } from 'otplib';

const options = Object.freeze({
  strategy: 'totp',
  algorithm: 'sha1',
  digits: 6,
  period: 30,
});

export function createSecret() {
  return generateSecret({ length: 20 });
}

export function getUri({ secret, email, issuer }) {
  for (const [name, value] of Object.entries({ secret, email, issuer })) {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new TypeError(`${name} must be a non-empty string`);
    }
  }

  return generateURI({ ...options, secret, label: email, issuer });
}

export async function checkCode({ secret, code } = {}) {
  if (typeof secret !== 'string' || secret.length === 0 ||
      typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
    return false;
  }

  try {
    const result = await verify({
      ...options,
      secret,
      token: code,
      epochTolerance: 0,
    });
    return result.valid === true;
  } catch {
    return false;
  }
}
