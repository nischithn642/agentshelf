const TRUTHY_VALUES = new Set(["true", "1", "yes", "on"]);
const FALSY_VALUES = new Set(["false", "0", "no", "off"]);

function parsePort(raw) {
  if (raw === undefined || raw === "") {
    return 3000;
  }

  const trimmed = String(raw).trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid PORT: expected an integer between 1 and 65535, got "${raw}"`);
  }

  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: expected an integer between 1 and 65535, got "${raw}"`);
  }

  return port;
}

function parseDebug(raw) {
  if (raw === undefined || raw === "") {
    return false;
  }

  const normalized = String(raw).trim().toLowerCase();
  if (TRUTHY_VALUES.has(normalized)) {
    return true;
  }
  if (FALSY_VALUES.has(normalized)) {
    return false;
  }

  throw new Error(`Invalid DEBUG: expected a boolean value, got "${raw}"`);
}

function parseDatabaseUrl(raw) {
  if (raw === undefined || String(raw).trim() === "") {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  const trimmed = String(raw).trim();
  try {
    new URL(trimmed);
  } catch {
    throw new Error(`Invalid DATABASE_URL: expected a valid URL, got "${raw}"`);
  }

  return trimmed;
}

export function loadConfig(env = process.env) {
  return {
    port: parsePort(env.PORT),
    debug: parseDebug(env.DEBUG),
    databaseUrl: parseDatabaseUrl(env.DATABASE_URL),
  };
}
