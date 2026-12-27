const DEFAULT_RESEND_API_URL = "https://api.resend.com/emails";
const REQUEST_TIMEOUT_MS = 10_000;
const SIMPLE_EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function sanitizeHeaderValue(value) {
  return value.replace(/[\r\n\0]+/g, " ").trim();
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function requireEmail(value, label) {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a non-empty email address.`);
  }
  const trimmed = value.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed) || !SIMPLE_EMAIL_PATTERN.test(trimmed)) {
    throw new Error(`Invalid ${label} email address.`);
  }
  return trimmed;
}

function requireName(value) {
  if (typeof value !== "string") {
    throw new TypeError("Recipient name must be a non-empty string.");
  }
  const cleaned = sanitizeHeaderValue(value);
  if (!cleaned) {
    throw new Error("Recipient name must not be empty.");
  }
  return cleaned;
}

function buildWelcomeEmail({ name, appName }) {
  const escapedName = escapeHtml(name);
  const subject = appName ? `Welcome to ${appName}, ${name}!` : `Welcome, ${name}!`;
  const intro = appName ? `Thanks for joining ${appName}.` : "Thanks for joining us.";

  const text = [
    `Hi ${name},`,
    "",
    `Welcome! ${intro}`,
    "We're glad to have you here. If you have any questions, just reply to this email.",
    "",
    appName ? `— The ${appName} team` : "— The team",
  ].join("\n");

  const heading = appName
    ? `Welcome to ${escapeHtml(appName)}, ${escapedName}!`
    : `Welcome, ${escapedName}!`;
  const signOff = appName ? `&mdash; The ${escapeHtml(appName)} team` : "&mdash; The team";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:24px;background-color:#f6f8fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2328;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #d0d7de;border-radius:8px;padding:32px;">
      <tr>
        <td>
          <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">${heading}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">Hi ${escapedName},</p>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${escapeHtml(intro)} We're glad to have you here. If you have any questions, just reply to this email.</p>
          <p style="margin:24px 0 0;font-size:14px;color:#57606a;">${signOff}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendWelcome({ to, name } = {}) {
  const recipientEmail = requireEmail(to, "recipient");
  const recipientName = requireName(name);

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing RESEND_API_KEY environment variable.");
  }

  const from = process.env.EMAIL_FROM?.trim();
  if (!from || /[\r\n\0]/.test(from)) {
    throw new Error("Missing or invalid EMAIL_FROM environment variable.");
  }

  const replyToRaw = process.env.EMAIL_REPLY_TO?.trim();
  const replyTo = replyToRaw ? requireEmail(replyToRaw, "EMAIL_REPLY_TO") : undefined;

  const appNameRaw = process.env.APP_NAME?.trim();
  const appName = appNameRaw ? sanitizeHeaderValue(appNameRaw) : undefined;

  const apiUrl = process.env.RESEND_API_URL?.trim() || DEFAULT_RESEND_API_URL;
  const { subject, text, html } = buildWelcomeEmail({ name: recipientName, appName });

  const payload = {
    from,
    to: [recipientEmail],
    subject,
    text,
    html,
  };
  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    const detail = errorBody ? `: ${errorBody.slice(0, 300)}` : "";
    throw new Error(`Failed to send welcome email (HTTP ${response.status})${detail}`);
  }

  return response.json();
}
