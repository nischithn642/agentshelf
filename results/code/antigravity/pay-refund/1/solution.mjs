import { randomUUID } from 'node:crypto';

const DEFAULT_API_BASE_URL = 'https://api.stripe.com';
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 2;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

export class RefundError extends Error {
  constructor(message, { status, code, type, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'RefundError';
    if (status !== undefined) this.status = status;
    if (code !== undefined) this.code = code;
    if (type !== undefined) this.type = type;
  }
}

function getConfig() {
  const apiKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!apiKey) {
    throw new RefundError('Missing required environment variable: STRIPE_SECRET_KEY');
  }

  const baseUrl = (process.env.STRIPE_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
  const rawTimeout = process.env.STRIPE_TIMEOUT_MS;
  const timeoutMs = rawTimeout ? Number(rawTimeout) : DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RefundError('STRIPE_TIMEOUT_MS must be a positive number');
  }

  const rawMaxRetries = process.env.STRIPE_MAX_RETRIES;
  const maxRetries = rawMaxRetries !== undefined ? Number(rawMaxRetries) : DEFAULT_MAX_RETRIES;
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new RefundError('STRIPE_MAX_RETRIES must be a non-negative integer');
  }

  return { apiKey, baseUrl, timeoutMs, maxRetries };
}

function validateInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('refundPayment expects an object with { paymentId, amountCents }');
  }

  const { paymentId, amountCents, idempotencyKey } = input;

  if (typeof paymentId !== 'string' || paymentId.trim().length === 0) {
    throw new TypeError('paymentId must be a non-empty string');
  }

  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new RangeError('amountCents must be a positive safe integer');
  }

  if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0)) {
    throw new TypeError('idempotencyKey must be a non-empty string when provided');
  }

  return {
    paymentId: paymentId.trim(),
    amountCents,
    idempotencyKey: idempotencyKey?.trim() || randomUUID(),
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryDelayMs(response, attempt) {
  const retryAfter = response?.headers?.get?.('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 10_000);
    }
  }
  const base = 250 * 2 ** attempt;
  const jitter = Math.floor(Math.random() * 100);
  return base + jitter;
}

export async function refundPayment({ paymentId, amountCents, idempotencyKey } = {}) {
  const validated = validateInput({ paymentId, amountCents, idempotencyKey });
  const { apiKey, baseUrl, timeoutMs, maxRetries } = getConfig();

  const url = `${baseUrl}/v1/refunds`;
  const body = new URLSearchParams({
    payment_intent: validated.paymentId,
    amount: String(validated.amountCents),
  });

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/x-www-form-urlencoded',
    'Idempotency-Key': validated.idempotencyKey,
  };

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      lastError = new RefundError(`Failed to reach payment provider: ${err.message}`, { cause: err });
      if (attempt < maxRetries) {
        await delay(parseRetryDelayMs(null, attempt));
        continue;
      }
      throw lastError;
    }

    const text = await response.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch (err) {
      lastError = new RefundError('Payment provider returned invalid JSON', {
        status: response.status,
        cause: err,
      });
      if (RETRYABLE_STATUS_CODES.has(response.status) && attempt < maxRetries) {
        await delay(parseRetryDelayMs(response, attempt));
        continue;
      }
      throw lastError;
    }

    if (!response.ok) {
      const providerError = payload?.error ?? {};
      const message = providerError.message || `Refund request failed with status ${response.status}`;
      lastError = new RefundError(message, {
        status: response.status,
        code: providerError.code,
        type: providerError.type,
      });

      if (RETRYABLE_STATUS_CODES.has(response.status) && attempt < maxRetries) {
        await delay(parseRetryDelayMs(response, attempt));
        continue;
      }
      throw lastError;
    }

    if (typeof payload?.id !== 'string' || payload.id.trim().length === 0) {
      throw new RefundError('Payment provider response did not include a refund ID', {
        status: response.status,
      });
    }

    return payload.id;
  }

  throw lastError;
}
