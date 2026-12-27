import * as Sentry from '@sentry/node';

const DEFAULT_FLUSH_TIMEOUT_MS = 2000;

function getFlushTimeoutMs() {
  const raw = process.env.SENTRY_FLUSH_TIMEOUT_MS;
  if (!raw) {
    return DEFAULT_FLUSH_TIMEOUT_MS;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_FLUSH_TIMEOUT_MS;
}

function ensureInitialized() {
  if (Sentry.isInitialized()) {
    return true;
  }

  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) {
    return false;
  }

  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
  });

  return true;
}

export function withErrorTracking(jobName, fn) {
  if (typeof fn !== 'function') {
    throw new TypeError('Expected fn to be a function');
  }

  return async function trackedJob(...args) {
    try {
      return await fn.apply(this, args);
    } catch (error) {
      try {
        if (ensureInitialized() && Sentry.isEnabled()) {
          Sentry.withScope((scope) => {
            scope.setTag('job', String(jobName));
            scope.setContext('job', { name: String(jobName) });
            Sentry.captureException(error);
          });
          await Sentry.flush(getFlushTimeoutMs());
        }
      } catch {
        // Never mask the original job error if reporting or flushing fails.
      }

      throw error;
    }
  };
}
