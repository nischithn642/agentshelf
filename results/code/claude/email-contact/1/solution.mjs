import nodemailer from 'nodemailer';

// Configuration (environment variables):
//   CONTACT_TO    - inbox that receives contact form messages (required)
//   CONTACT_FROM  - sender address on a domain we control (defaults to SMTP_USER)
//   SMTP_URL      - full connection URL, e.g. smtps://user:pass@smtp.example.com:465
//   or SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS

const MAX_NAME = 200;
const MAX_EMAIL = 254;
const MAX_MESSAGE = 10_000;

// Pragmatic address check; the real proof is whether a reply arrives.
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

export class ContactValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ContactValidationError';
  }
}

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  const env = process.env;
  if (env.SMTP_URL) {
    transporter = nodemailer.createTransport(env.SMTP_URL);
  } else {
    if (!env.SMTP_HOST) throw new Error('SMTP_URL or SMTP_HOST must be set');
    const port = Number(env.SMTP_PORT || 587);
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port,
      secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

function clean(value, field, max) {
  if (typeof value !== 'string') throw new ContactValidationError(`${field} is required`);
  const trimmed = value.trim();
  if (!trimmed) throw new ContactValidationError(`${field} is required`);
  if (trimmed.length > max) throw new ContactValidationError(`${field} is too long`);
  return trimmed;
}

export async function sendContact({ name, email, message } = {}) {
  const to = process.env.CONTACT_TO;
  if (!to) throw new Error('CONTACT_TO is not set');
  const from = process.env.CONTACT_FROM || process.env.SMTP_USER;
  if (!from) throw new Error('CONTACT_FROM (or SMTP_USER) must be set');

  // Collapse control characters in single-line fields so they cannot inject headers.
  const safeName = clean(name, 'name', MAX_NAME).replace(/[\x00-\x1f\x7f]+/g, ' ');
  const safeEmail = clean(email, 'email', MAX_EMAIL);
  if (/[\x00-\x1f\x7f]/.test(safeEmail) || !EMAIL_RE.test(safeEmail)) {
    throw new ContactValidationError('email is invalid');
  }
  const safeMessage = clean(message, 'message', MAX_MESSAGE);

  // Send from our own domain (visitor addresses would fail SPF/DKIM/DMARC);
  // Reply-To points replies at the visitor.
  const info = await getTransporter().sendMail({
    from: { name: `${safeName} via contact form`, address: from },
    to,
    replyTo: { name: safeName, address: safeEmail },
    subject: `Contact form: ${safeName}`,
    text: `Name: ${safeName}\nEmail: ${safeEmail}\n\n${safeMessage}\n`,
  });

  return { messageId: info.messageId };
}
