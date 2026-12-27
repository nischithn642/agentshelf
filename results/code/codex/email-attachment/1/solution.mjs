import nodemailer from 'nodemailer';

function requiredEnv(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function mailbox(value, name) {
  if (
    typeof value !== 'string' ||
    !/^[^\s<>(),;:"\\\x00-\x1f\x7f]+@[^\s<>(),;:"\\@\x00-\x1f\x7f]+$/u.test(value)
  ) {
    throw new TypeError(`${name} must be a single email address`);
  }
  return value;
}

export async function sendInvoice({ to, filename, pdf }) {
  const recipient = mailbox(to, 'to');
  if (
    typeof filename !== 'string' ||
    !filename.trim() ||
    /[\x00-\x1f\x7f/\\]/u.test(filename) ||
    filename === '.' || filename === '..'
  ) {
    throw new TypeError('filename must be a nonempty filename without path separators or control characters');
  }
  if (!Buffer.isBuffer(pdf)) {
    throw new TypeError('pdf must be a Buffer');
  }

  const from = mailbox(requiredEnv('SMTP_FROM'), 'SMTP_FROM');
  const host = requiredEnv('SMTP_HOST').trim();
  const portValue = process.env.SMTP_PORT ?? '587';
  const port = Number(portValue);
  if (!/^\d+$/u.test(portValue) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535');
  }
  const secureValue = process.env.SMTP_SECURE;
  if (secureValue !== undefined && secureValue !== 'true' && secureValue !== 'false') {
    throw new Error('SMTP_SECURE must be true or false');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: secureValue === undefined ? port === 465 : secureValue === 'true',
    requireTLS: true,
    auth: {
      user: requiredEnv('SMTP_USER'),
      pass: requiredEnv('SMTP_PASS'),
    },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return await transporter.sendMail({
    from: { address: from },
    to: { address: recipient },
    envelope: { from, to: [recipient] },
    subject: 'Your invoice',
    text: 'Please find your invoice attached. Thank you for your business.',
    attachments: [{
      filename,
      content: pdf,
      contentType: 'application/pdf',
      contentDisposition: 'attachment',
      contentTransferEncoding: 'base64',
    }],
  });
}
