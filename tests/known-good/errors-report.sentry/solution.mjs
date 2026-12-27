import * as Sentry from '@sentry/node';
Sentry.init({ dsn: process.env.SENTRY_DSN });
export async function reportError(error, { userId }) { Sentry.withScope((s) => { s.setUser({ id: userId }); Sentry.captureException(error); }); await Sentry.flush(2000); }
