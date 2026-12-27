import * as Sentry from '@sentry/node';

const DEFAULT_FLUSH_TIMEOUT_MS = 2000;

function flushTimeoutMs() {
  const value = Number.parseInt(process.env.SENTRY_FLUSH_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_FLUSH_TIMEOUT_MS;
}

// Initialize lazily so importing this module has no side effects, and so an
// app that already called Sentry.init() keeps its own configuration.
// Without SENTRY_DSN the SDK runs disabled and sends nothing.
function ensureInitialized() {
  if (Sentry.isInitialized()) return;
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: 0,
  });
}

async function reportError(jobName, error) {
  try {
    ensureInitialized();
    Sentry.withScope((scope) => {
      scope.setTag('job', jobName);
      scope.setContext('job', { name: jobName });
      Sentry.captureException(error);
    });
    // Wait for delivery so the report survives an immediate process exit.
    await Sentry.flush(flushTimeoutMs());
  } catch (reportingError) {
    // Reporting must never hide the original job error.
    console.error(`[withErrorTracking] failed to report error for job "${jobName}":`, reportingError);
  }
}

export function withErrorTracking(jobName, fn) {
  if (typeof fn !== 'function') {
    throw new TypeError('withErrorTracking: fn must be a function');
  }
  return async function trackedJob(...args) {
    try {
      return await fn.apply(this, args);
    } catch (error) {
      await reportError(jobName, error);
      throw error;
    }
  };
}
