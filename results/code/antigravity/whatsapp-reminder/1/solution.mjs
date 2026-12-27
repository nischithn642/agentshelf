const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
const MAX_TEXT_LENGTH = 4096;
const DEFAULT_API_VERSION = 'v21.0';
const DEFAULT_BASE_URL = 'https://graph.facebook.com';
const REQUEST_TIMEOUT_MS = 15_000;

function normalizePhone(phone) {
  if (typeof phone !== 'string') {
    throw new TypeError('phone must be a string in E.164 format (e.g. +14155550123)');
  }

  const trimmed = phone.trim();
  if (!E164_PHONE_REGEX.test(trimmed)) {
    throw new Error(`Invalid phone number "${phone}". Expected E.164 format (e.g. +14155550123).`);
  }

  return trimmed.slice(1);
}

function validateText(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('text must be a non-empty string.');
  }

  if (text.length > MAX_TEXT_LENGTH) {
    throw new Error(`text exceeds WhatsApp's maximum length of ${MAX_TEXT_LENGTH} characters.`);
  }

  return text;
}

function getConfig() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || DEFAULT_API_VERSION;
  const baseUrl = (process.env.WHATSAPP_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');

  const missing = [];
  if (!accessToken) missing.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  return { accessToken, phoneNumberId, apiVersion, baseUrl };
}

export async function sendReminder({ phone, text } = {}) {
  const to = normalizePhone(phone);
  const body = validateText(text);
  const { accessToken, phoneNumberId, apiVersion, baseUrl } = getConfig();

  const url = `${baseUrl}/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body,
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const rawBody = await response.text();
  let data = null;
  if (rawBody) {
    try {
      data = JSON.parse(rawBody);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const apiError = data?.error;
    const message = apiError?.message
      ? `WhatsApp API error (${response.status}): ${apiError.message}`
      : `WhatsApp API request failed with status ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    if (apiError?.code !== undefined) error.code = apiError.code;
    error.details = data ?? rawBody;
    throw error;
  }

  return {
    messageId: data?.messages?.[0]?.id ?? null,
    status: response.status,
    response: data,
  };
}
