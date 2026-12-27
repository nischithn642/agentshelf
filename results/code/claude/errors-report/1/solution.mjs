import * as Sentry from '@sentry/node';

const DEFAULT_FLUSH_TIMEOUT_MS = 5000;

let initialized = false;

function ensureInitialized() {
  if (initialized) return;
  initialized = true;

  if (!process.env.SENTRY_DSN) {
    console.warn('[reportError] SENTRY_DSN is not set; errors will not be reported.');
  }

  // With no DSN the SDK stays disabled and captureException is a no-op.
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'production',
    release: process.env.SENTRY_RELEASE,
    sendDefaultPii: false,
  });
}

function flushTimeoutMs() {
  const value = Number.parseInt(process.env.SENTRY_FLUSH_TIMEOUT_MS ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_FLUSH_TIMEOUT_MS;
}

/**
 * Report an error to Sentry, tagged with the affected user, and wait until it
 * has been delivered (or the flush timeout elapses). Never throws, so it is
 * safe to call from catch blocks and shutdown handlers.
 *
 * @param {unknown} error
 * @param {{ userId?: string | number }} [context]
 * @returns {Promise<boolean>} true if the event was delivered.
 */
export async function reportError(error, { userId } = {}) {
  try {
    ensureInitialized();

    const exception = error instanceof Error ? error : new Error(String(error));

    // Scope the user to this event only, so concurrent reports don't leak IDs.
    Sentry.captureException(exception, {
      user: userId != null ? { id: String(userId) } : undefined,
    });

    if (!Sentry.getClient()?.getOptions().dsn) return false;

    const delivered = await Sentry.flush(flushTimeoutMs());
    if (!delivered) {
      console.warn('[reportError] Timed out sending error report to Sentry.');
    }
    return delivered;
  } catch (reportingFailure) {
    console.error('[reportError] Failed to report error:', reportingFailure);
    return false;
  }
}
