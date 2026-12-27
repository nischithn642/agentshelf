// Generates ad images from a text prompt using the OpenAI Images API.
//
// Configuration (environment variables):
//   OPENAI_API_KEY        required
//   OPENAI_BASE_URL       optional, default https://api.openai.com/v1
//   OPENAI_IMAGE_MODEL    optional, default gpt-image-1
//   OPENAI_IMAGE_SIZE     optional, default 1024x1024
//   OPENAI_IMAGE_QUALITY  optional, default auto
//   OPENAI_IMAGE_TIMEOUT_MS optional, default 120000
//   OPENAI_IMAGE_MAX_RETRIES optional, default 3

const MAX_PROMPT_LENGTH = 32000;

function config() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY environment variable is not set');
  }
  return {
    apiKey,
    baseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
    size: process.env.OPENAI_IMAGE_SIZE || '1024x1024',
    quality: process.env.OPENAI_IMAGE_QUALITY || 'auto',
    timeoutMs: positiveInt(process.env.OPENAI_IMAGE_TIMEOUT_MS, 120_000),
    maxRetries: positiveInt(process.env.OPENAI_IMAGE_MAX_RETRIES, 3, true),
  };
}

function positiveInt(value, fallback, allowZero = false) {
  const n = Number.parseInt(value ?? '', 10);
  if (Number.isNaN(n) || n < 0 || (n === 0 && !allowZero)) return fallback;
  return n;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

function retryDelay(attempt, response) {
  const retryAfter = response?.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (!Number.isNaN(seconds)) return Math.min(seconds * 1000, 60_000);
  }
  const base = 500 * 2 ** attempt;
  return Math.min(base + Math.random() * base, 20_000);
}

async function readError(response) {
  try {
    const body = await response.json();
    return body?.error?.message || JSON.stringify(body);
  } catch {
    return response.statusText;
  }
}

async function requestImage(cfg, prompt) {
  const body = {
    model: cfg.model,
    prompt,
    n: 1,
    size: cfg.size,
  };
  // dall-e-* models use different quality values and need an explicit response format.
  if (cfg.model.startsWith('dall-e')) {
    body.response_format = 'b64_json';
  } else {
    body.quality = cfg.quality;
  }

  let lastError;
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    let response;
    try {
      response = await fetch(`${cfg.baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      // Network failure or timeout: retry.
      lastError = new Error(`Image request failed: ${err.message}`, { cause: err });
      if (attempt < cfg.maxRetries) {
        await sleep(retryDelay(attempt));
        continue;
      }
      throw lastError;
    }

    if (response.ok) return response.json();

    const message = await readError(response);
    lastError = new Error(`Image API error ${response.status}: ${message}`);
    lastError.status = response.status;
    if (!isRetryableStatus(response.status) || attempt >= cfg.maxRetries) throw lastError;
    await sleep(retryDelay(attempt, response));
  }
  throw lastError;
}

async function download(url, timeoutMs) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`Failed to download generated image: ${response.status} ${response.statusText}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function makePicture({ prompt } = {}) {
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    throw new TypeError('prompt must be a non-empty string');
  }
  const text = prompt.trim();
  if (text.length > MAX_PROMPT_LENGTH) {
    throw new RangeError(`prompt must be at most ${MAX_PROMPT_LENGTH} characters`);
  }

  const cfg = config();
  const result = await requestImage(cfg, text);
  const image = result?.data?.[0];

  if (image?.b64_json) {
    const buffer = Buffer.from(image.b64_json, 'base64');
    if (buffer.length === 0) throw new Error('Image API returned empty image data');
    return buffer;
  }
  if (image?.url) {
    return download(image.url, cfg.timeoutMs);
  }
  throw new Error('Image API response did not contain an image');
}
