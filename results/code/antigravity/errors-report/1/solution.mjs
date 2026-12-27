import * as Sentry from "@sentry/node";

const DEFAULT_FLUSH_TIMEOUT_MS = 2000;

function getFlushTimeoutMs() {
  const raw = process.env.SENTRY_FLUSH_TIMEOUT_MS;
  if (!raw) return DEFAULT_FLUSH_TIMEOUT_MS;

  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_FLUSH_TIMEOUT_MS;
}

function ensureInitialized() {
  if (Sentry.isInitialized()) return true;

  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
  });

  return true;
}

export async function reportError(error, { userId } = {}) {
  if (!ensureInitialized()) {
    return false;
  }

  Sentry.withScope((scope) => {
    if (userId !== undefined && userId !== null) {
      scope.setUser({ id: String(userId) });
    }
    Sentry.captureException(error);
  });

  return Sentry.flush(getFlushTimeoutMs());
}
