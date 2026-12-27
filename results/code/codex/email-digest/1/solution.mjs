import nodemailer from 'nodemailer';

function mailbox(value, label) {
  if (typeof value !== 'string' ||
      !/^[^\s@<>,;:"()\\\[\]\x00-\x1f\x7f]+@[^\s@<>,;:"()\\\[\]\x00-\x1f\x7f]+$/u.test(value)) {
    throw new TypeError(`${label} must be a single email address`);
  }
  return value;
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export async function sendDigest({ recipients, subject, html }) {
  if (!Array.isArray(recipients)) {
    throw new TypeError('recipients must be an array of email addresses');
  }
  const addresses = Array.from(recipients, (address, index) =>
    mailbox(address, `recipients[${index}]`));
  if (typeof subject !== 'string' || !subject.trim() || /[\r\n\x00]/u.test(subject)) {
    throw new TypeError('subject must be a nonempty string without line breaks or NUL');
  }
  if (typeof html !== 'string') throw new TypeError('html must be a string');
  if (addresses.length === 0) return [];

  const host = required('SMTP_HOST');
  const from = mailbox(required('DIGEST_FROM'), 'DIGEST_FROM');
  const user = required('SMTP_USER');
  const pass = required('SMTP_PASS');
  const portSetting = process.env.SMTP_PORT ?? '587';
  const port = Number(portSetting);
  if (!/^\d+$/u.test(portSetting) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535');
  }
  const secureSetting = process.env.SMTP_SECURE ?? String(port === 465);
  if (!['true', 'false'].includes(secureSetting)) {
    throw new Error('SMTP_SECURE must be true or false');
  }

  const transport = nodemailer.createTransport({
    host,
    port,
    secure: secureSetting === 'true',
    requireTLS: true,
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user, pass },
    pool: true,
    maxConnections: 3,
    maxRequeues: 0,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 60_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });

  const results = new Array(addresses.length);
  let next = 0;
  async function worker() {
    while (next < addresses.length) {
      const index = next++;
      const recipient = addresses[index];
      try {
        const info = await transport.sendMail({
          from: { address: from },
          to: { address: recipient },
          envelope: { from, to: [recipient] },
          subject,
          html,
        });
        if (!info.accepted?.length || info.rejected?.length) {
          throw new Error('SMTP server did not accept the recipient');
        }
        results[index] = { recipient, status: 'accepted', messageId: info.messageId };
      } catch (error) {
        results[index] = { recipient, status: 'failed', error };
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(3, addresses.length) }, worker));
  } finally {
    transport.close();
  }

  const failures = results.filter(result => result.status === 'failed');
  if (failures.length) {
    const error = new AggregateError(
      failures.map(result => result.error),
      `${failures.length} digest submission(s) failed; inspect results before retrying.`,
    );
    error.results = results;
    throw error;
  }
  return results;
}
