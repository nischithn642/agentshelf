const TRUE_VALUES = new Set(['true', '1', 'yes', 'on']);
const FALSE_VALUES = new Set(['false', '0', 'no', 'off']);

function read(env, name) {
  const value = env?.[name];
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  return trimmed === '' ? undefined : trimmed;
}

function parsePort(env) {
  const raw = read(env, 'PORT');
  if (raw === undefined) return 3000;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid PORT: expected an integer between 1 and 65535, got "${raw}"`);
  }
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: expected an integer between 1 and 65535, got "${raw}"`);
  }
  return port;
}

function parseDebug(env) {
  const raw = read(env, 'DEBUG');
  if (raw === undefined) return false;
  const normalized = raw.toLowerCase();
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  throw new Error(`Invalid DEBUG: expected true/false, 1/0, yes/no, or on/off, got "${raw}"`);
}

function parseDatabaseUrl(env) {
  const raw = read(env, 'DATABASE_URL');
  if (raw === undefined) {
    throw new Error('Missing required environment variable DATABASE_URL');
  }
  if (!URL.canParse(raw)) {
    // Don't echo the value: it may contain credentials.
    throw new Error('Invalid DATABASE_URL: expected a valid URL');
  }
  return raw;
}

export function loadConfig(env = process.env) {
  const errors = [];
  const result = {};
  for (const [key, parse] of [
    ['port', parsePort],
    ['debug', parseDebug],
    ['databaseUrl', parseDatabaseUrl],
  ]) {
    try {
      result[key] = parse(env);
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (errors.length > 0) {
    throw new Error(`Invalid configuration:\n- ${errors.join('\n- ')}`);
  }
  return Object.freeze(result);
}
