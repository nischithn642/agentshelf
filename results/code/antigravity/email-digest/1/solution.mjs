import { createHash } from 'node:crypto';

const DEFAULT_API_BASE_URL = 'https://api.resend.com';
const MAX_BATCH_SIZE = 100;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 3;
const BASE_RETRY_DELAY_MS = 500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = (process.env.DIGEST_FROM ?? process.env.EMAIL_FROM)?.trim();
  const replyTo = process.env.DIGEST_REPLY_TO?.trim();
  const apiBaseUrl = (process.env.RESEND_API_URL?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, '');

  if (!apiKey) {
    throw new Error('Missing required environment variable: RESEND_API_KEY');
  }
  if (!from) {
    throw new Error('Missing required environment variable: DIGEST_FROM (or EMAIL_FROM)');
  }

  return { apiKey, from, replyTo, apiBaseUrl };
}

function normalizeRecipients(recipients) {
  if (!Array.isArray(recipients)) {
    throw new TypeError('recipients must be an array of email addresses');
  }

  const seen = new Set();
  const normalized = [];

  for (const entry of recipients) {
    if (typeof entry !== 'string') {
      throw new TypeError(`Invalid recipient address: expected string, got ${typeof entry}`);
    }

    const address = entry.trim();
    if (!EMAIL_PATTERN.test(address)) {
      throw new Error(`Invalid recipient email address: "${entry}"`);
    }

    const key = address.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(address);
    }
  }

  return normalized;
}

function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function buildIdempotencyKey(from, subject, html, recipients) {
  return createHash('sha256')
    .update(JSON.stringify({ from, subject, html, recipients }))
    .digest('hex');
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function getRetryDelayMs(response, attempt) {
  const retryAfter = response?.headers?.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return seconds * 1000;
    }
  }
  return BASE_RETRY_DELAY_MS * 2 ** attempt;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postBatch({ apiBaseUrl, apiKey, payload, idempotencyKey }) {
  const url = `${apiBaseUrl}/emails/batch`;
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        await sleep(getRetryDelayMs(null, attempt));
        continue;
      }
      throw lastError;
    }

    if (response.ok) {
      return await response.json();
    }

    const bodyText = await response.text().catch(() => '');
    const error = new Error(
      `Email API request failed with status ${response.status}${bodyText ? `: ${bodyText}` : ''}`
    );
    error.status = response.status;
    lastError = error;

    if (isRetryableStatus(response.status) && attempt < MAX_RETRIES) {
      await sleep(getRetryDelayMs(response, attempt));
      continue;
    }

    throw lastError;
  }

  throw lastError;
}

export async function sendDigest({ recipients, subject, html } = {}) {
  if (typeof subject !== 'string' || !subject.trim()) {
    throw new TypeError('subject must be a non-empty string');
  }
  if (typeof html !== 'string' || !html.trim()) {
    throw new TypeError('html must be a non-empty string');
  }

  const normalizedRecipients = normalizeRecipients(recipients);
  if (normalizedRecipients.length === 0) {
    return { sent: 0, failed: 0, ids: [], errors: [] };
  }

  const { apiKey, from, replyTo, apiBaseUrl } = getConfig();
  const batches = chunkArray(normalizedRecipients, MAX_BATCH_SIZE);

  const ids = [];
  const errors = [];
  let sent = 0;
  let failed = 0;

  for (const batchRecipients of batches) {
    const payload = batchRecipients.map((recipient) => {
      const message = {
        from,
        to: [recipient],
        subject,
        html,
      };
      if (replyTo) {
        message.reply_to = replyTo;
      }
      return message;
    });

    const idempotencyKey = buildIdempotencyKey(from, subject, html, batchRecipients);

    try {
      const result = await postBatch({ apiBaseUrl, apiKey, payload, idempotencyKey });
      const data = Array.isArray(result?.data) ? result.data : [];
      for (const item of data) {
        if (item?.id) {
          ids.push(item.id);
        }
      }
      sent += data.length || batchRecipients.length;
    } catch (error) {
      failed += batchRecipients.length;
      errors.push({
        recipients: batchRecipients,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { sent, failed, ids, errors };
}
