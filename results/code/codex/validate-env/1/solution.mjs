export function loadConfig(env) {
  let port = 3000;
  let debug = false;

  if (env.PORT !== undefined) {
    if (typeof env.PORT !== 'string' || !/^\d+$/.test(env.PORT.trim())) {
      throw new Error('PORT must be an integer between 1 and 65535');
    }
    port = Number(env.PORT.trim());
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('PORT must be an integer between 1 and 65535');
    }
  }

  if (env.DEBUG !== undefined) {
    if (typeof env.DEBUG !== 'string') {
      throw new Error('DEBUG must be "true" or "false"');
    }
    const value = env.DEBUG.trim().toLowerCase();
    if (value !== 'true' && value !== 'false') {
      throw new Error('DEBUG must be "true" or "false"');
    }
    debug = value === 'true';
  }

  if (typeof env.DATABASE_URL !== 'string' || env.DATABASE_URL.trim() === '') {
    throw new Error('DATABASE_URL is required and must be a valid absolute URL');
  }
  const databaseUrl = env.DATABASE_URL.trim();
  try {
    new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL must be a valid absolute URL');
  }

  return { port, debug, databaseUrl };
}
