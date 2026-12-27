// Pragmatic email check: one "@", no whitespace, dot-separated domain labels,
// and a TLD of at least two letters. Full RFC 5322 is not worth matching.
const EMAIL_RE =
  /^[^\s@]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;

const MIN_PASSWORD_LENGTH = 8;
const MIN_AGE = 18;
const MAX_AGE = 150;

function checkEmail(value) {
  if (typeof value !== 'string') return { error: 'Email is required.' };
  const email = value.trim();
  if (email === '') return { error: 'Email is required.' };
  if (email.length > 254 || email.split('@')[0].length > 64 || !EMAIL_RE.test(email)) {
    return { error: 'Email must be a valid email address.' };
  }
  return { value: email };
}

function checkPassword(value) {
  if (typeof value !== 'string' || value === '') return { error: 'Password is required.' };
  // Count code points, not UTF-16 units, so emoji etc. count as one character.
  if ([...value].length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  return { value };
}

function checkAge(value) {
  let age = value;
  // Form submissions often send numbers as strings; accept plain digit strings.
  if (typeof age === 'string') {
    const trimmed = age.trim();
    if (trimmed === '') return { error: 'Age is required.' };
    if (!/^\d+$/.test(trimmed)) return { error: 'Age must be a whole number.' };
    age = Number(trimmed);
  }
  if (age === undefined || age === null) return { error: 'Age is required.' };
  if (typeof age !== 'number' || !Number.isSafeInteger(age)) {
    return { error: 'Age must be a whole number.' };
  }
  if (age < MIN_AGE) return { error: `You must be at least ${MIN_AGE} years old.` };
  if (age > MAX_AGE) return { error: 'Age must be a realistic value.' };
  return { value: age };
}

const FIELDS = { email: checkEmail, password: checkPassword, age: checkAge };

export function parseSignup(input) {
  try {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return {
        ok: false,
        errors: {
          email: 'Email is required.',
          password: 'Password is required.',
          age: 'Age is required.',
        },
      };
    }

    const data = {};
    const errors = {};
    for (const [field, check] of Object.entries(FIELDS)) {
      let result;
      try {
        // Only read own properties so prototype values can't sneak in.
        const raw = Object.hasOwn(input, field) ? input[field] : undefined;
        result = check(raw);
      } catch {
        // A hostile getter or proxy threw while reading the field.
        result = { error: `${field[0].toUpperCase()}${field.slice(1)} is invalid.` };
      }
      if ('error' in result) errors[field] = result.error;
      else data[field] = result.value;
    }

    return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, data };
  } catch {
    return { ok: false, errors: { input: 'Sign-up data could not be read.' } };
  }
}
