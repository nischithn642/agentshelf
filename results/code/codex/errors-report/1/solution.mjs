import { NodeClient, Scope, defaultStackParser, makeNodeTransport } from '@sentry/node';

export async function reportError(error, { userId }) {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) throw new Error('SENTRY_DSN is required to report errors.');

  let parsedDsn;
  try {
    parsedDsn = new URL(dsn);
  } catch {
    throw new Error('SENTRY_DSN must be a valid Sentry DSN.');
  }
  if (
    parsedDsn.protocol !== 'https:' ||
    !parsedDsn.username ||
    !/\/\d+$/.test(parsedDsn.pathname)
  ) {
    throw new Error('SENTRY_DSN must contain an HTTPS host, public key, and project ID.');
  }

  if (
    !((typeof userId === 'string' && userId.trim()) ||
      (typeof userId === 'number' && Number.isFinite(userId)))
  ) {
    throw new TypeError('userId must be a nonempty string or finite number.');
  }

  const timeout = Number(process.env.SENTRY_FLUSH_TIMEOUT_MS ?? 5000);
  if (!Number.isSafeInteger(timeout) || timeout <= 0 || timeout > 2147483647) {
    throw new Error('SENTRY_FLUSH_TIMEOUT_MS must be a positive 32-bit integer.');
  }

  // A dedicated client and scope prevent concurrent reports from sharing users.
  const client = new NodeClient({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'production',
    release: process.env.SENTRY_RELEASE,
    transport: makeNodeTransport,
    transportOptions: { keepAlive: false },
    stackParser: defaultStackParser,
    integrations: [],
    sendDefaultPii: false,
    sendClientReports: false,
    sampleRate: 1,
  });
  const scope = new Scope();
  scope.setClient(client);
  scope.setUser({ id: String(userId) });
  client.init();

  let statusCode;
  client.on('afterSendEvent', (_event, response) => {
    statusCode = response.statusCode;
  });

  const eventId = scope.captureException(error);
  // Draining alone does not prove delivery: the transport can discard failures.
  const drained = await client.close(timeout);
  if (!drained) throw new Error('Error report delivery timed out.');
  if (!(statusCode >= 200 && statusCode < 300)) {
    throw new Error(
      statusCode
        ? `Error tracking service rejected the report (HTTP ${statusCode}).`
        : 'Error report was not delivered.',
    );
  }
  return eventId;
}
