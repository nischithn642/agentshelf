import * as Sentry from '@sentry/node';
Sentry.init({ dsn: process.env.SENTRY_DSN });
export const withErrorTracking = (jobName, fn) => async (...a) => { try { return await fn(...a); } catch (e) { Sentry.captureException(e, { tags: { job: jobName } }); await Sentry.flush(2000); throw e; } };
