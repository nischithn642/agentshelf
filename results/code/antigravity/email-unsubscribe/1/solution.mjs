const RESEND_API_URL = 'https://api.resend.com/emails';
const ONE_CLICK_POST_VALUE = 'List-Unsubscribe=One-Click';
const HEADER_INJECTION_RE = /[\r\n]/;

function assertNoCRLF(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string`);
  }
  if (HEADER_INJECTION_RE.test(value)) {
    throw new TypeError(`${fieldName} must not contain newline characters`);
  }
}

function validateUnsubscribeUrl(unsubscribeUrl) {
  assertNoCRLF(unsubscribeUrl, 'unsubscribeUrl');

  let parsed;
  try {
    parsed = new URL(unsubscribeUrl);
  } catch {
    throw new TypeError('unsubscribeUrl must be a valid URL');
  }

  if (parsed.protocol !== 'https:') {
    throw new TypeError('unsubscribeUrl must use the https: protocol for RFC 8058 one-click unsubscribe');
  }

  return parsed.href;
}

function buildListUnsubscribeHeader(httpsUrl, mailtoAddress) {
  if (!mailtoAddress) {
    return `<${httpsUrl}>`;
  }

  const trimmed = mailtoAddress.trim();
  if (HEADER_INJECTION_RE.test(trimmed)) {
    throw new TypeError('UNSUBSCRIBE_MAILTO must not contain newline characters');
  }

  const mailtoUri = trimmed.startsWith('mailto:') ? trimmed : `mailto:${trimmed}`;
  return `<${mailtoUri}>, <${httpsUrl}>`;
}

/**
 * Send a single newsletter email via the Resend API with RFC 8058 / Gmail
 * one-click unsubscribe headers.
 *
 * Required environment variables:
 *   - RESEND_API_KEY
 *   - EMAIL_FROM
 *
 * Optional environment variables:
 *   - UNSUBSCRIBE_MAILTO (email address or mailto: URI included as fallback)
 *   - RESEND_API_URL (override API endpoint)
 */
export async function sendNewsletter({ to, subject, html, unsubscribeUrl }) {
  assertNoCRLF(to, 'to');
  assertNoCRLF(subject, 'subject');
  if (typeof html !== 'string' || html.trim().length === 0) {
    throw new TypeError('html must be a non-empty string');
  }

  const safeUnsubscribeUrl = validateUnsubscribeUrl(unsubscribeUrl);

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('Missing required environment variable: RESEND_API_KEY');
  }

  const from = process.env.EMAIL_FROM;
  if (!from) {
    throw new Error('Missing required environment variable: EMAIL_FROM');
  }
  assertNoCRLF(from, 'EMAIL_FROM');

  const endpoint = process.env.RESEND_API_URL || RESEND_API_URL;
  const listUnsubscribe = buildListUnsubscribeHeader(
    safeUnsubscribeUrl,
    process.env.UNSUBSCRIBE_MAILTO,
  );

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: from.trim(),
      to: [to.trim()],
      subject: subject.trim(),
      html,
      headers: {
        'List-Unsubscribe': listUnsubscribe,
        'List-Unsubscribe-Post': ONE_CLICK_POST_VALUE,
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `Failed to send newsletter (${response.status} ${response.statusText})${body ? `: ${body}` : ''}`,
    );
  }

  return response.json();
}
