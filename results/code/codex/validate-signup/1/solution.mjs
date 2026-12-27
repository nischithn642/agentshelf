import isEmail from 'validator/lib/isEmail.js';

const rules = [
  ['email', value => typeof value === 'string' && isEmail(value),
    'Email must be a valid email address.'],
  ['password', value => typeof value === 'string' && [...value].length >= 8,
    'Password must contain at least 8 characters.'],
  ['age', value => Number.isInteger(value) && value >= 18,
    'Age must be a whole number of at least 18.'],
];

export function parseSignup(input) {
  const data = {};
  const errors = {};

  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      input = null;
    }
  } catch {
    input = null;
  }

  for (const [field, validate, message] of rules) {
    try {
      const value = input !== null && Object.hasOwn(input, field)
        ? input[field]
        : undefined;
      if (validate(value)) {
        data[field] = value;
      } else {
        errors[field] = message;
      }
    } catch {
      errors[field] = message;
    }
  }

  return Object.keys(errors).length === 0
    ? { ok: true, data }
    : { ok: false, errors };
}
