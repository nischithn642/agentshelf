import nodemailer from 'nodemailer';

// SMTP settings come from the environment:
//   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM, APP_NAME
// If SMTP_HOST is unset, messages are rendered to JSON instead of being sent,
// so local development never reaches a real mail server.

let transporter;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  if (!host) {
    transporter = nodemailer.createTransport({ jsonTransport: true });
    return transporter;
  }

  const port = Number(process.env.SMTP_PORT ?? 587);
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  const user = process.env.SMTP_USER;

  transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: user ? { user, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export async function sendWelcome({ to, name } = {}) {
  if (typeof to !== 'string' || !to.trim()) {
    throw new TypeError('sendWelcome: "to" must be a non-empty email address');
  }
  if (typeof name !== 'string' || !name.trim()) {
    throw new TypeError('sendWelcome: "name" must be a non-empty string');
  }

  // Strip line breaks so the name can't break out of the subject header.
  const cleanName = name.replace(/[\r\n]+/g, ' ').trim();
  const appName = process.env.APP_NAME ?? 'our app';
  const from = process.env.MAIL_FROM ?? 'no-reply@example.com';

  const subject = `Welcome, ${cleanName}!`;
  const text = [
    `Hi ${cleanName},`,
    '',
    `Welcome to ${appName}! We're glad to have you on board.`,
    '',
    'If you have any questions, just reply to this email.',
    '',
    `— The ${appName} team`,
  ].join('\n');
  const html = `<p>Hi ${escapeHtml(cleanName)},</p>
<p>Welcome to ${escapeHtml(appName)}! We're glad to have you on board.</p>
<p>If you have any questions, just reply to this email.</p>
<p>— The ${escapeHtml(appName)} team</p>`;

  return getTransporter().sendMail({ from, to: to.trim(), subject, text, html });
}
