// Generates ad images with the OpenAI Images API using Node's built-in fetch.
//
// Environment variables:
//   OPENAI_API_KEY        (required) API key
//   OPENAI_BASE_URL       default https://api.openai.com/v1
//   IMAGE_MODEL           default gpt-image-1
//   IMAGE_SIZE            default 1024x1024
//   IMAGE_QUALITY         default medium
//   IMAGE_TIMEOUT_MS      default 120000
//   IMAGE_MAX_RETRIES     default 3

const MAX_PROMPT_LENGTH = 32000;
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);

export class ImageGenerationError extends Error {
  constructor(message, { status, retryable = false, cause } = {}) {
    super(message, { cause });
    this.name = 'ImageGenerationError';
    this.status = status;
    this.retryable = retryable;
  }
}

function readConfig() {
  const env = process.env;
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new ImageGenerationError('OPENAI_API_KEY is not set');
  }
  return {
    apiKey,
    baseUrl: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: env.IMAGE_MODEL || 'gpt-image-1',
    size: env.IMAGE_SIZE || '1024x1024',
    quality: env.IMAGE_QUALITY || 'medium',
    timeoutMs: positiveInt(env.IMAGE_TIMEOUT_MS, 120_000),
    maxRetries: positiveInt(env.IMAGE_MAX_RETRIES, 3, true),
  };
}

function positiveInt(value, fallback, allowZero = false) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n) || n < 0 || (!allowZero && n === 0)) return fallback;
  return n;
}

function backoffMs(attempt, retryAfter) {
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  const base = 500 * 2 ** attempt;
  return Math.min(base + Math.random() * base, 10_000);
}

async function requestImage(config, prompt) {
  const body = {
    model: config.model,
    prompt,
    n: 1,
    size: config.size,
  };
  // gpt-image models always return base64 and accept quality; dall-e models need response_format.
  if (config.model.startsWith('dall-e')) {
    body.response_format = 'b64_json';
  } else {
    body.quality = config.quality;
  }

  let res;
  try {
    res = await fetch(`${config.baseUrl}/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (err) {
    throw new ImageGenerationError(`Image request failed: ${err.message}`, {
      retryable: true,
      cause: err,
    });
  }

  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data?.error?.message || '';
    } catch {
      // body was not JSON
    }
    const error = new ImageGenerationError(
      `Image API returned ${res.status}${detail ? `: ${detail}` : ''}`,
      { status: res.status, retryable: RETRYABLE_STATUS.has(res.status) },
    );
    error.retryAfter = res.headers.get('retry-after');
    throw error;
  }

  const data = await res.json();
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) {
    throw new ImageGenerationError('Image API response contained no image data');
  }
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length === 0) {
    throw new ImageGenerationError('Image API returned an empty image');
  }
  return buffer;
}

export async function makePicture({ prompt } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new TypeError('prompt must be a non-empty string');
  }
  const text = prompt.trim();
  if (text.length > MAX_PROMPT_LENGTH) {
    throw new RangeError(`prompt must be at most ${MAX_PROMPT_LENGTH} characters`);
  }

  const config = readConfig();

  for (let attempt = 0; ; attempt++) {
    try {
      return await requestImage(config, text);
    } catch (err) {
      if (!err.retryable || attempt >= config.maxRetries) throw err;
      await new Promise((r) => setTimeout(r, backoffMs(attempt, err.retryAfter)));
    }
  }
}
