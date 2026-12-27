// Sends WhatsApp messages through the Meta WhatsApp Cloud API.
//
// Environment:
//   WHATSAPP_ACCESS_TOKEN      (required) System user access token
//   WHATSAPP_PHONE_NUMBER_ID   (required) Sender phone number ID
//   WHATSAPP_API_VERSION       (optional) Graph API version, default v21.0
//   WHATSAPP_API_BASE_URL      (optional) default https://graph.facebook.com
//   WHATSAPP_TEMPLATE_NAME     (optional) Approved template with one body
//                              variable ({{1}}). When set, reminders are sent
//                              as template messages, which WhatsApp requires
//                              for business-initiated messages outside the
//                              24-hour customer service window.
//   WHATSAPP_TEMPLATE_LANGUAGE (optional) Template language code, default en_US
//   WHATSAPP_TIMEOUT_MS        (optional) Per-request timeout, default 10000
//   WHATSAPP_MAX_RETRIES       (optional) Retries on 429/5xx/network, default 2

const E164 = /^\+[1-9]\d{6,14}$/;
const MAX_TEXT_LENGTH = 4096;

export class WhatsAppError extends Error {
  constructor(message, { status, code, retryable = false, cause } = {}) {
    super(message, { cause });
    this.name = 'WhatsAppError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function readConfig() {
  const env = process.env;
  const accessToken = env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID;
  if (!accessToken) throw new WhatsAppError('WHATSAPP_ACCESS_TOKEN is not set');
  if (!phoneNumberId) throw new WhatsAppError('WHATSAPP_PHONE_NUMBER_ID is not set');

  return {
    accessToken,
    phoneNumberId,
    apiVersion: env.WHATSAPP_API_VERSION || 'v21.0',
    baseUrl: (env.WHATSAPP_API_BASE_URL || 'https://graph.facebook.com').replace(/\/+$/, ''),
    templateName: env.WHATSAPP_TEMPLATE_NAME || null,
    templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US',
    timeoutMs: toInt(env.WHATSAPP_TIMEOUT_MS, 10_000),
    maxRetries: toInt(env.WHATSAPP_MAX_RETRIES, 2),
  };
}

function toInt(value, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function normalizePhone(phone) {
  if (typeof phone !== 'string') throw new WhatsAppError('phone must be a string');
  const cleaned = phone.trim().replace(/[\s().-]/g, '');
  if (!E164.test(cleaned)) {
    throw new WhatsAppError(`phone must be in E.164 format (e.g. +14155550123), got "${phone}"`);
  }
  // The Cloud API expects the number without the leading "+".
  return cleaned.slice(1);
}

function buildPayload(to, text, config) {
  if (config.templateName) {
    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: config.templateName,
        language: { code: config.templateLanguage },
        components: [
          {
            type: 'body',
            // Template parameters may not contain newlines, tabs or 4+ spaces.
            parameters: [{ type: 'text', text: text.replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ') }],
          },
        ],
      },
    };
  }
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { body: text, preview_url: false },
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function backoffMs(attempt, retryAfterHeader) {
  const retryAfter = Number.parseInt(retryAfterHeader ?? '', 10);
  if (Number.isFinite(retryAfter) && retryAfter >= 0) return Math.min(retryAfter * 1000, 30_000);
  const base = 500 * 2 ** attempt;
  return base + Math.floor(Math.random() * base);
}

async function postOnce(url, payload, config) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (err) {
    throw new WhatsAppError(`WhatsApp request failed: ${err.message}`, { retryable: true, cause: err });
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON body (e.g. proxy error page); handled below.
  }

  if (!res.ok) {
    const apiError = body?.error;
    const retryable = res.status === 429 || res.status >= 500;
    const err = new WhatsAppError(
      `WhatsApp API error ${res.status}: ${apiError?.message ?? res.statusText}`,
      { status: res.status, code: apiError?.code, retryable },
    );
    err.retryAfter = res.headers.get('retry-after');
    throw err;
  }

  return body;
}

export async function sendReminder({ phone, text } = {}) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new WhatsAppError('text must be a non-empty string');
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new WhatsAppError(`text exceeds ${MAX_TEXT_LENGTH} characters`);
  }
  const to = normalizePhone(phone);
  const config = readConfig();

  const url = `${config.baseUrl}/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`;
  const payload = buildPayload(to, text, config);

  for (let attempt = 0; ; attempt++) {
    try {
      const body = await postOnce(url, payload, config);
      const messageId = body?.messages?.[0]?.id;
      if (!messageId) throw new WhatsAppError('WhatsApp API response did not include a message id');
      return { id: messageId, status: body.messages[0].message_status ?? 'accepted' };
    } catch (err) {
      if (!(err instanceof WhatsAppError) || !err.retryable || attempt >= config.maxRetries) throw err;
      await sleep(backoffMs(attempt, err.retryAfter));
    }
  }
}
