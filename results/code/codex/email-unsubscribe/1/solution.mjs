import nodemailer from 'nodemailer';
import { createPrivateKey } from 'node:crypto';

function requiredEnv(name) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function headerValue(value, name) {
  if (typeof value !== 'string' || !value.trim() || /[\x00-\x1f\x7f]/.test(value)) {
    throw new TypeError(`${name} must be a nonempty string without control characters`);
  }
  return value;
}

function mailbox(value, name) {
  headerValue(value, name);
  if (!/^[^\s<>(),;:"\\@]+@[^\s<>(),;:"\\@]+\.[^\s<>(),;:"\\@]+$/.test(value)) {
    throw new TypeError(`${name} must be a single bare email address`);
  }
  return value;
}

export async function sendNewsletter({ to, subject, html, unsubscribeUrl }) {
  mailbox(to, 'to');
  headerValue(subject, 'subject');
  if (typeof html !== 'string' || !html.trim()) {
    throw new TypeError('html must be a nonempty string');
  }
  headerValue(unsubscribeUrl, 'unsubscribeUrl');
  const url = new URL(unsubscribeUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || /[\s<>]/.test(unsubscribeUrl)) {
    throw new TypeError('unsubscribeUrl must be an HTTPS URL without credentials, fragments, whitespace, or angle brackets');
  }

  const from = mailbox(requiredEnv('NEWSLETTER_FROM'), 'NEWSLETTER_FROM');
  const domainName = headerValue(requiredEnv('DKIM_DOMAIN'), 'DKIM_DOMAIN');
  const keySelector = headerValue(requiredEnv('DKIM_SELECTOR'), 'DKIM_SELECTOR');
  if (from.split('@')[1].toLowerCase() !== domainName.toLowerCase()) {
    throw new Error('DKIM_DOMAIN must match the NEWSLETTER_FROM domain');
  }
  const privateKey = requiredEnv('DKIM_PRIVATE_KEY').replace(/\\n/g, '\n');
  const key = createPrivateKey(privateKey);
  if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048) {
    throw new Error('DKIM_PRIVATE_KEY must be an RSA private key of at least 2048 bits');
  }
  const port = Number(process.env.SMTP_PORT ?? '465');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535');
  }

  const transport = nodemailer.createTransport({
    host: requiredEnv('SMTP_HOST'),
    port,
    secure: port === 465,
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
    dkim: {
      domainName,
      keySelector,
      privateKey,
      headerFieldNames: 'from:to:subject:mime-version:content-type:content-transfer-encoding:list-unsubscribe:list-unsubscribe-post',
    },
  });

  try {
    return await transport.sendMail({
      from,
      to,
      subject,
      html,
      headers: {
        'List-Unsubscribe': `<${url.href}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
  } finally {
    transport.close();
  }
}
