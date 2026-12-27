const EMAIL_LOCAL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/;
const TLD_RE = /^[a-zA-Z]{2,}$/;

function isValidEmail(value) {
  if (value.length === 0 || value.length > 254) {
    return false;
  }

  const atIndex = value.indexOf('@');
  if (atIndex === -1 || atIndex !== value.lastIndexOf('@')) {
    return false;
  }

  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);

  if (
    local.length === 0 ||
    local.length > 64 ||
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !EMAIL_LOCAL_RE.test(local)
  ) {
    return false;
  }

  if (domain.length === 0 || domain.length > 253) {
    return false;
  }

  const labels = domain.split('.');
  if (labels.length < 2) {
    return false;
  }

  for (const label of labels) {
    if (label.length === 0 || label.length > 63 || !DOMAIN_LABEL_RE.test(label)) {
      return false;
    }
  }

  const tld = labels[labels.length - 1];
  return TLD_RE.test(tld);
}

function readField(input, key) {
  try {
    return { ok: true, value: input[key] };
  } catch {
    return { ok: false, value: undefined };
  }
}

export function parseSignup(input) {
  const errors = {};

  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return {
      ok: false,
      errors: {
        email: 'Email must be a valid email address.',
        password: 'Password must be at least 8 characters long.',
        age: 'Age must be a whole number of 18 or more.',
      },
    };
  }

  const emailField = readField(input, 'email');
  let email;
  if (!emailField.ok || typeof emailField.value !== 'string') {
    errors.email = 'Email must be a valid email address.';
  } else {
    const trimmed = emailField.value.trim();
    if (!isValidEmail(trimmed)) {
      errors.email = 'Email must be a valid email address.';
    } else {
      email = trimmed;
    }
  }

  const passwordField = readField(input, 'password');
  let password;
  if (!passwordField.ok || typeof passwordField.value !== 'string' || passwordField.value.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else {
    password = passwordField.value;
  }

  const ageField = readField(input, 'age');
  let age;
  if (
    !ageField.ok ||
    typeof ageField.value !== 'number' ||
    !Number.isSafeInteger(ageField.value) ||
    ageField.value < 18
  ) {
    errors.age = 'Age must be a whole number of 18 or more.';
  } else {
    age = ageField.value;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    data: { email, password, age },
  };
}
