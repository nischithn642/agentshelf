import { setTimeout as delay } from 'node:timers/promises';

function integerSetting(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function configuration() {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('OPENAI_API_KEY is required');
  const model = (process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small').trim();
  if (!model) throw new Error('OPENAI_EMBEDDING_MODEL must not be empty');
  const url = new URL(process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1');
  if (url.protocol !== 'https:' && !(
    url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  )) {
    throw new Error('OPENAI_BASE_URL must use HTTPS (HTTP is allowed for localhost)');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('OPENAI_BASE_URL must not contain credentials, a query, or a fragment');
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/embeddings`;
  return {
    key, model, url,
    batchSize: integerSetting('EMBEDDING_BATCH_SIZE', 32, 1, 2048),
    timeout: integerSetting('EMBEDDING_TIMEOUT_MS', 30_000, 1, 300_000),
    retries: integerSetting('EMBEDDING_MAX_RETRIES', 2, 0, 5),
  };
}

function retryDelay(response, attempt) {
  const header = response?.headers.get('retry-after');
  if (header) {
    const seconds = Number(header);
    const milliseconds = Number.isFinite(seconds)
      ? seconds * 1000 : Date.parse(header) - Date.now();
    if (Number.isFinite(milliseconds)) return Math.min(60_000, Math.max(0, milliseconds));
  }
  return Math.min(30_000, 500 * 2 ** attempt) + Math.random() * 250;
}

async function requestEmbeddings(input, config) {
  const body = JSON.stringify({ model: config.model, input, encoding_format: 'float' });
  for (let attempt = 0; attempt <= config.retries; attempt++) {
    let response;
    try {
      response = await fetch(config.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.key}`,
          'Content-Type': 'application/json',
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(config.timeout),
      });
    } catch {
      if (attempt === config.retries) {
        throw new Error('Embedding request failed due to a network error or timeout');
      }
      await delay(retryDelay(null, attempt));
      continue;
    }
    if (response.ok) {
      try {
        return await response.json();
      } catch {
        throw new Error('Embedding API returned unreadable JSON or its response timed out');
      }
    }
    await response.body?.cancel().catch(() => {});
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === config.retries) {
      const error = new Error(`Embedding API request failed (HTTP ${response.status})`);
      error.status = response.status;
      throw error;
    }
    await delay(retryDelay(response, attempt));
  }
}

export async function embed(texts) {
  if (!Array.isArray(texts)) throw new TypeError('texts must be an array of strings');
  const input = Array.from(texts);
  for (let i = 0; i < input.length; i++) {
    if (typeof input[i] !== 'string' || input[i].trim().length === 0) {
      throw new TypeError(`texts[${i}] must be a non-empty string`);
    }
  }
  if (input.length === 0) return [];
  const config = configuration();
  const embeddings = new Array(input.length);
  let dimensions;
  for (let offset = 0; offset < input.length; offset += config.batchSize) {
    const batch = input.slice(offset, offset + config.batchSize);
    const payload = await requestEmbeddings(batch, config);
    if (!Array.isArray(payload?.data) || payload.data.length !== batch.length) {
      throw new Error('Embedding API returned an incorrect number of embeddings');
    }
    const seen = new Set();
    for (const item of payload.data) {
      const index = item?.index;
      const vector = item?.embedding;
      if (!Number.isInteger(index) || index < 0 || index >= batch.length || seen.has(index)) {
        throw new Error('Embedding API returned invalid or duplicate indices');
      }
      if (!Array.isArray(vector) || vector.length === 0 || !vector.every(Number.isFinite)) {
        throw new Error('Embedding API returned an invalid embedding');
      }
      dimensions ??= vector.length;
      if (vector.length !== dimensions) {
        throw new Error('Embedding API returned inconsistent embedding dimensions');
      }
      seen.add(index);
      embeddings[offset + index] = vector;
    }
  }
  return embeddings;
}
