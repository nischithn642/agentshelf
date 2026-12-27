// Generates ad images with the OpenAI Images API using Node's built-in fetch.
//
// Environment variables:
//   OPENAI_API_KEY        (required) API key
//   OPENAI_BASE_URL       (optional) defaults to https://api.openai.com/v1
//   OPENAI_IMAGE_MODEL    (optional) defaults to gpt-image-1
//   OPENAI_IMAGE_SIZE     (optional) defaults to 1024x1024
//   OPENAI_IMAGE_QUALITY  (optional) defaults to "auto"
//   OPENAI_IMAGE_TIMEOUT_MS (optional) per-attempt timeout, defaults to 120000
//   OPENAI_IMAGE_MAX_RETRIES (optional) defaults to 2

const MAX_PROMPT_LENGTH = 32000;

function config() {
  const env = process.env;
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY environment variable is not set");
  }
  return {
    apiKey,
    baseUrl: (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, ""),
    model: env.OPENAI_IMAGE_MODEL || "gpt-image-1",
    size: env.OPENAI_IMAGE_SIZE || "1024x1024",
    quality: env.OPENAI_IMAGE_QUALITY || "auto",
    timeoutMs: positiveInt(env.OPENAI_IMAGE_TIMEOUT_MS, 120_000),
    maxRetries: nonNegativeInt(env.OPENAI_IMAGE_MAX_RETRIES, 2),
  };
}

function positiveInt(value, fallback) {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function nonNegativeInt(value, fallback) {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function backoffMs(attempt, retryAfterHeader) {
  const retryAfter = Number.parseFloat(retryAfterHeader ?? "");
  if (Number.isFinite(retryAfter) && retryAfter >= 0) {
    return Math.min(retryAfter * 1000, 30_000);
  }
  const base = 500 * 2 ** attempt;
  return Math.min(base + Math.random() * base, 10_000);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class ImageGenerationError extends Error {
  constructor(message, { status, code, cause } = {}) {
    super(message, { cause });
    this.name = "ImageGenerationError";
    this.status = status;
    this.code = code;
  }
}

async function requestImage(cfg, prompt) {
  const res = await fetch(`${cfg.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: cfg.model,
      prompt,
      n: 1,
      size: cfg.size,
      quality: cfg.quality,
    }),
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });

  if (!res.ok) {
    let message = `Image API request failed with status ${res.status}`;
    let code;
    try {
      const body = await res.json();
      if (body?.error?.message) message += `: ${body.error.message}`;
      code = body?.error?.code ?? body?.error?.type;
    } catch {
      // Non-JSON error body; keep the generic message.
    }
    const err = new ImageGenerationError(message, { status: res.status, code });
    err.retryAfter = res.headers.get("retry-after");
    throw err;
  }

  const body = await res.json();
  const item = body?.data?.[0];
  if (item?.b64_json) {
    return Buffer.from(item.b64_json, "base64");
  }
  if (item?.url) {
    const imgRes = await fetch(item.url, { signal: AbortSignal.timeout(cfg.timeoutMs) });
    if (!imgRes.ok) {
      throw new ImageGenerationError(`Failed to download generated image (status ${imgRes.status})`, {
        status: imgRes.status,
      });
    }
    return Buffer.from(await imgRes.arrayBuffer());
  }
  throw new ImageGenerationError("Image API response did not contain image data");
}

export async function makePicture({ prompt } = {}) {
  if (typeof prompt !== "string" || prompt.trim() === "") {
    throw new TypeError("prompt must be a non-empty string");
  }
  const text = prompt.trim();
  if (text.length > MAX_PROMPT_LENGTH) {
    throw new RangeError(`prompt must be at most ${MAX_PROMPT_LENGTH} characters`);
  }

  const cfg = config();

  for (let attempt = 0; ; attempt++) {
    try {
      const buffer = await requestImage(cfg, text);
      if (buffer.length === 0) {
        throw new ImageGenerationError("Image API returned an empty image");
      }
      return buffer;
    } catch (err) {
      const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
      const isNetwork = err instanceof TypeError && !(err instanceof ImageGenerationError);
      const retryable =
        isTimeout || isNetwork || (err instanceof ImageGenerationError && err.status && isRetryableStatus(err.status));

      if (!retryable || attempt >= cfg.maxRetries) {
        if (err instanceof ImageGenerationError) throw err;
        throw new ImageGenerationError(`Image generation failed: ${err?.message ?? err}`, { cause: err });
      }
      await sleep(backoffMs(attempt, err?.retryAfter));
    }
  }
}
