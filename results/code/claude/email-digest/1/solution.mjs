import nodemailer from 'nodemailer';

// Configuration (environment variables):
//   SMTP_URL                  e.g. smtps://user:pass@smtp.example.com:465 (takes precedence)
//   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS
//   DIGEST_FROM               e.g. "Weekly Digest <digest@example.com>" (required)
//   DIGEST_REPLY_TO           optional
//   DIGEST_LIST_UNSUBSCRIBE   optional, e.g. "<mailto:unsubscribe@example.com>"
//   DIGEST_CONCURRENCY        parallel sends (default 5)
//   DIGEST_MAX_RETRIES        retries per recipient on transient errors (default 3)

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;

let cachedTransport;

function intFromEnv(name, fallback) {
  const n = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function getTransport() {
  if (cachedTransport) return cachedTransport;

  const pool = { pool: true, maxConnections: intFromEnv('DIGEST_CONCURRENCY', 5) || 1 };

  if (process.env.SMTP_URL) {
    cachedTransport = nodemailer.createTransport(process.env.SMTP_URL, pool);
    return cachedTransport;
  }

  const host = process.env.SMTP_HOST;
  if (!host) {
    throw new Error('Email is not configured: set SMTP_URL or SMTP_HOST');
  }
  const port = intFromEnv('SMTP_PORT', 587);
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  const auth = process.env.SMTP_USER
    ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' }
    : undefined;

  cachedTransport = nodemailer.createTransport({ host, port, secure, auth, ...pool });
  return cachedTransport;
}

function htmlToText(html) {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

function isTransient(err) {
  const code = err?.responseCode;
  if (typeof code === 'number') return code >= 400 && code < 500; // SMTP 4xx = temporary
  return ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'ECONNRESET', 'EDNS'].includes(err?.code);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendOne(transport, message, maxRetries) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await transport.sendMail(message);
    } catch (err) {
      if (attempt >= maxRetries || !isTransient(err)) throw err;
      await sleep(Math.min(30_000, 500 * 2 ** attempt) + Math.random() * 250);
    }
  }
}

/**
 * Sends the digest as one separate email per recipient, so no recipient
 * ever sees another recipient's address.
 *
 * Resolves with a per-recipient report; it does not throw on individual
 * delivery failures (inspect `failed`). Throws on invalid input or missing config.
 */
export async function sendDigest({ recipients, subject, html } = {}) {
  if (!Array.isArray(recipients)) throw new TypeError('recipients must be an array');
  if (typeof subject !== 'string' || !subject.trim()) throw new TypeError('subject is required');
  if (typeof html !== 'string' || !html.trim()) throw new TypeError('html is required');

  const from = process.env.DIGEST_FROM;
  if (!from) throw new Error('DIGEST_FROM is not set');

  // Normalise, dedupe (case-insensitive), and separate out invalid addresses.
  const seen = new Set();
  const valid = [];
  const invalid = [];
  for (const raw of recipients) {
    const addr = typeof raw === 'string' ? raw.trim() : '';
    if (!addr || /[\r\n]/.test(addr) || !EMAIL_RE.test(addr)) {
      invalid.push(raw);
      continue;
    }
    const key = addr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(addr);
  }

  const result = { sent: [], failed: [], invalid };
  if (valid.length === 0) return result;

  const transport = getTransport();
  const text = htmlToText(html);
  const concurrency = Math.max(1, intFromEnv('DIGEST_CONCURRENCY', 5));
  const maxRetries = intFromEnv('DIGEST_MAX_RETRIES', 3);

  const headers = {};
  if (process.env.DIGEST_LIST_UNSUBSCRIBE) {
    headers['List-Unsubscribe'] = process.env.DIGEST_LIST_UNSUBSCRIBE;
    if (/^<https?:/i.test(process.env.DIGEST_LIST_UNSUBSCRIBE)) {
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
  }

  let next = 0;
  async function worker() {
    while (next < valid.length) {
      const to = valid[next++];
      try {
        const info = await sendOne(
          transport,
          {
            from,
            to, // exactly one recipient per message; never cc/bcc others
            replyTo: process.env.DIGEST_REPLY_TO || undefined,
            subject,
            html,
            text,
            headers,
          },
          maxRetries,
        );
        result.sent.push({ to, messageId: info.messageId });
      } catch (err) {
        result.failed.push({ to, error: err?.message ?? String(err) });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, valid.length) }, worker));
  return result;
}
