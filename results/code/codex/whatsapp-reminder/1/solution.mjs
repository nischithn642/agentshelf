function setting(name, pattern) {
  const value = process.env[name]?.trim();
  if (!value || (pattern && !pattern.test(value))) {
    throw new Error(`Missing or invalid environment variable: ${name}`);
  }
  return value;
}

export class WhatsAppError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'WhatsAppError';
    Object.assign(this, details);
  }
}

export async function sendReminder({ phone, text } = {}) {
  if (typeof phone !== 'string' || !/^\+[1-9]\d{1,14}$/.test(phone)) {
    throw new TypeError('phone must be an E.164 number, such as +14155550123');
  }
  if (typeof text !== 'string' || !text.trim() || text.length > 1024) {
    throw new TypeError('text must contain 1–1024 characters and not be blank');
  }
  if (/[\r\n\t]| {5}/.test(text)) {
    throw new TypeError('Template text cannot contain newlines, tabs, or more than four consecutive spaces');
  }

  const token = setting('WHATSAPP_ACCESS_TOKEN', /^\S+$/);
  const sender = setting('WHATSAPP_PHONE_NUMBER_ID', /^\d+$/);
  const version = setting('WHATSAPP_GRAPH_API_VERSION', /^v\d+\.\d+$/);
  const template = setting('WHATSAPP_REMINDER_TEMPLATE_NAME', /^[a-z0-9_]+$/);
  const language = setting('WHATSAPP_TEMPLATE_LANGUAGE', /^[a-z]{2,3}(?:_[A-Z]{2})?$/);
  const timeout = Number(process.env.WHATSAPP_TIMEOUT_MS ?? 15000);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) {
    throw new Error('WHATSAPP_TIMEOUT_MS must be an integer between 1 and 120000');
  }

  // Use an approved utility template with one positional body parameter {{1}}.
  // The caller is responsible for recipient consent and honoring opt-outs.
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: phone.slice(1),
    type: 'template',
    template: {
      name: template,
      language: { code: language },
      components: [{ type: 'body', parameters: [{ type: 'text', text }] }],
    },
  };

  let response;
  let raw;
  try {
    response = await fetch(`https://graph.facebook.com/${version}/${sender}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: 'error',
    });
    raw = await response.text();
  } catch {
    // A timeout or lost response does not prove the message was not accepted.
    throw new WhatsAppError('WhatsApp request failed; delivery outcome is unknown. Do not retry blindly.', {
      outcome: 'unknown',
      httpStatus: response?.status,
    });
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new WhatsAppError('WhatsApp returned an invalid response; delivery outcome is unknown.', {
      outcome: 'unknown',
      httpStatus: response.status,
    });
  }

  if (!response.ok || data?.error) {
    // Keep provider response text, credentials, and recipient data out of errors.
    throw new WhatsAppError('WhatsApp did not confirm acceptance of the reminder.', {
      outcome: response.status >= 500 ? 'unknown' : 'rejected',
      httpStatus: response.status,
      code: typeof data?.error?.code === 'number' ? data.error.code : undefined,
      subcode: typeof data?.error?.error_subcode === 'number' ? data.error.error_subcode : undefined,
    });
  }

  const messageId = data?.messages?.[0]?.id;
  if (typeof messageId !== 'string' || !messageId) {
    throw new WhatsAppError('WhatsApp returned no message ID; delivery outcome is unknown.', {
      outcome: 'unknown',
      httpStatus: response.status,
    });
  }

  // API acceptance is not delivery; final delivery status arrives via webhooks.
  return { messageId, status: 'accepted' };
}
