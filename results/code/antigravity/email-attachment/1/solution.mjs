import { randomUUID } from "node:crypto";

const DEFAULT_API_URL = "https://api.resend.com/emails";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 500;
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 255;

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const CONTROL_CHARS_PATTERN = /[\x00-\x1f\x7f]/;
const INVALID_FILENAME_CHARS = /[/\\]/;

function assertSafeEmail(value, label) {
  if (typeof value !== "string") {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHARS_PATTERN.test(trimmed) || !EMAIL_PATTERN.test(trimmed)) {
    throw new RangeError(`${label} is not a valid email address`);
  }
  return trimmed;
}

function assertSafeFilename(value) {
  if (typeof value !== "string") {
    throw new TypeError("filename must be a non-empty string");
  }
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_FILENAME_LENGTH ||
    CONTROL_CHARS_PATTERN.test(trimmed) ||
    INVALID_FILENAME_CHARS.test(trimmed) ||
    trimmed === "." ||
    trimmed === ".."
  ) {
    throw new RangeError("filename must be a safe, non-empty file name");
  }
  return trimmed;
}

function assertPdfBuffer(value) {
  if (!Buffer.isBuffer(value)) {
    throw new TypeError("pdf must be a Buffer");
  }
  if (value.length === 0) {
    throw new RangeError("pdf Buffer must not be empty");
  }
  if (value.length > MAX_PDF_BYTES) {
    throw new RangeError(`pdf exceeds maximum size of ${MAX_PDF_BYTES} bytes`);
  }
}

function getConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing required environment variable: RESEND_API_KEY");
  }

  const from = process.env.INVOICE_FROM_EMAIL?.trim();
  if (!from || CONTROL_CHARS_PATTERN.test(from)) {
    throw new Error("Missing or invalid required environment variable: INVOICE_FROM_EMAIL");
  }

  const replyToRaw = process.env.INVOICE_REPLY_TO?.trim();
  const replyTo = replyToRaw ? assertSafeEmail(replyToRaw, "INVOICE_REPLY_TO") : undefined;

  const apiUrl = process.env.RESEND_API_URL?.trim() || DEFAULT_API_URL;
  let parsedUrl;
  try {
    parsedUrl = new URL(apiUrl);
  } catch {
    throw new Error("Invalid environment variable: RESEND_API_URL");
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new Error("RESEND_API_URL must use http or https");
  }

  return { apiKey, from, replyTo, apiUrl: parsedUrl.toString() };
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function getRetryDelayMs(response, attempt) {
  const retryAfter = response?.headers?.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 10_000);
    }
    const dateMs = Date.parse(retryAfter);
    if (!Number.isNaN(dateMs)) {
      return Math.min(Math.max(0, dateMs - Date.now()), 10_000);
    }
  }
  return RETRY_BASE_DELAY_MS * 2 ** attempt;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendInvoice(params) {
  if (!params || typeof params !== "object") {
    throw new TypeError("sendInvoice expects an options object with { to, filename, pdf }");
  }

  const to = assertSafeEmail(params.to, "to");
  const filename = assertSafeFilename(params.filename);
  assertPdfBuffer(params.pdf);

  const { apiKey, from, replyTo, apiUrl } = getConfig();
  const idempotencyKey = randomUUID();

  const payload = {
    from,
    to: [to],
    subject: `Your invoice (${filename})`,
    text: `Please find your invoice attached as ${filename}.`,
    attachments: [
      {
        filename,
        content: params.pdf.toString("base64"),
        content_type: "application/pdf",
      },
    ],
  };

  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const body = JSON.stringify(payload);
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;
    try {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        await delay(RETRY_BASE_DELAY_MS * 2 ** attempt);
        continue;
      }
      throw new Error(`Failed to send invoice email: ${error?.message ?? error}`, { cause: error });
    }

    if (response.ok) {
      const data = await response.json();
      return { id: data.id };
    }

    const errorText = (await response.text().catch(() => "")).slice(0, 500);
    lastError = new Error(
      `Email provider responded with status ${response.status}${errorText ? `: ${errorText}` : ""}`,
    );

    if (isRetryableStatus(response.status) && attempt < MAX_RETRIES) {
      await delay(getRetryDelayMs(response, attempt));
      continue;
    }

    throw lastError;
  }

  throw lastError;
}
