// Text embeddings via an OpenAI-compatible /embeddings endpoint.
//
// Environment:
//   OPENAI_API_KEY        required
//   EMBEDDING_MODEL       default "text-embedding-3-small"
//   EMBEDDING_BASE_URL    default "https://api.openai.com/v1" (any OpenAI-compatible API works)
//   EMBEDDING_DIMENSIONS  optional; shortens vectors on models that support it
//   EMBEDDING_TIMEOUT_MS  per-request timeout, default 30000
//   EMBEDDING_MAX_RETRIES retries on 429/5xx/network errors, default 5

const MAX_INPUTS_PER_REQUEST = 2048;
// Rough cap on characters per request to stay under the API's per-request token limit.
const MAX_CHARS_PER_REQUEST = 600_000;
const CONCURRENCY = 4;

function config() {
  const env = process.env;
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not set');
  const dimensions = env.EMBEDDING_DIMENSIONS ? Number(env.EMBEDDING_DIMENSIONS) : undefined;
  if (dimensions !== undefined && !(Number.isInteger(dimensions) && dimensions > 0)) {
    throw new Error('EMBEDDING_DIMENSIONS must be a positive integer');
  }
  return {
    apiKey,
    model: env.EMBEDDING_MODEL || 'text-embedding-3-small',
    baseUrl: (env.EMBEDDING_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    dimensions,
    timeoutMs: Number(env.EMBEDDING_TIMEOUT_MS) || 30_000,
    maxRetries: env.EMBEDDING_MAX_RETRIES !== undefined ? Number(env.EMBEDDING_MAX_RETRIES) : 5,
  };
}

function toBatches(texts) {
  const batches = [];
  let current = [];
  let chars = 0;
  texts.forEach((text, index) => {
    if (current.length && (current.length >= MAX_INPUTS_PER_REQUEST || chars + text.length > MAX_CHARS_PER_REQUEST)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push({ text, index });
    chars += text.length;
  });
  if (current.length) batches.push(current);
  return batches;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(attempt, response) {
  const header = response?.headers.get('retry-after');
  const seconds = header ? Number(header) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 60_000);
  return Math.min(500 * 2 ** attempt, 20_000) * (0.5 + Math.random() / 2);
}

async function requestEmbeddings(cfg, inputs) {
  const body = { model: cfg.model, input: inputs, encoding_format: 'float' };
  if (cfg.dimensions) body.dimensions = cfg.dimensions;

  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(`${cfg.baseUrl}/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      if (attempt >= cfg.maxRetries) throw new Error(`Embedding request failed: ${err.message}`, { cause: err });
      await sleep(retryDelay(attempt));
      continue;
    }

    if (response.ok) {
      const json = await response.json();
      const data = json?.data;
      if (!Array.isArray(data) || data.length !== inputs.length) {
        throw new Error('Embedding API returned an unexpected number of embeddings');
      }
      const out = new Array(inputs.length);
      for (const item of data) out[item.index] = item.embedding;
      if (out.some((e) => !Array.isArray(e))) throw new Error('Embedding API returned malformed data');
      return out;
    }

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt >= cfg.maxRetries) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Embedding API error ${response.status}: ${detail.slice(0, 500)}`);
    }
    await response.body?.cancel().catch(() => {});
    await sleep(retryDelay(attempt, response));
  }
}

export async function embed(texts) {
  if (!Array.isArray(texts)) throw new TypeError('embed(texts) expects an array of strings');
  texts.forEach((t, i) => {
    if (typeof t !== 'string') throw new TypeError(`texts[${i}] is not a string`);
  });
  if (texts.length === 0) return [];

  const cfg = config();
  // The API rejects empty strings; a single space keeps positions aligned.
  const cleaned = texts.map((t) => (t.trim() === '' ? ' ' : t.replace(/\n/g, ' ')));
  const batches = toBatches(cleaned);
  const results = new Array(texts.length);

  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next++];
      const vectors = await requestEmbeddings(cfg, batch.map((b) => b.text));
      batch.forEach((b, i) => {
        results[b.index] = vectors[i];
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
  return results;
}
