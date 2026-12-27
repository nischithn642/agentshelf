import * as Sentry from '@sentry/node';
import { writeSync } from 'node:fs';
import { inspect } from 'node:util';

let client;

function trackingClient() {
  if (client) return client;
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) throw new Error('SENTRY_DSN is not configured');

  const initialized = Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.SENTRY_RELEASE,
    defaultIntegrations: false,
    sendDefaultPii: false,
    sampleRate: 1,
  });
  if (!initialized?.getDsn()) {
    throw new Error('SENTRY_DSN is invalid');
  }
  client = initialized;
  return client;
}

function reportLocally(jobName, error, reportingError) {
  try {
    writeSync(2, `${inspect({
      message: 'Job error could not be confirmed as reported to Sentry',
      jobName,
      error,
      reportingError,
    }, { customInspect: false, getters: false })}\n`);
  } catch {
    // A broken stderr must not replace the job's original error.
  }
}

export function withErrorTracking(jobName, fn) {
  if (typeof jobName !== 'string' || !jobName.trim()) {
    throw new TypeError('jobName must be a non-empty string');
  }
  if (typeof fn !== 'function') {
    throw new TypeError('fn must be a function');
  }

  return async function (...args) {
    try {
      return await Reflect.apply(fn, this, args);
    } catch (error) {
      try {
        const timeout = Number(process.env.SENTRY_FLUSH_TIMEOUT_MS ?? 5000);
        if (!Number.isSafeInteger(timeout) || timeout <= 0) {
          throw new Error('SENTRY_FLUSH_TIMEOUT_MS must be a positive integer');
        }
        const reporter = trackingClient();
        const scope = new Sentry.Scope();
        scope.setClient(reporter);
        scope.setTag('jobName', jobName);
        scope.setContext('job', { name: jobName });
        scope.captureException(error);
        if (!await reporter.flush(timeout)) {
          throw new Error('Sentry flush did not complete before the timeout');
        }
      } catch (reportingError) {
        reportLocally(jobName, error, reportingError);
      }
      throw error;
    }
  };
}
