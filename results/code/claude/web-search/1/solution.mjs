// Web search backed by the Brave Search API (https://api.search.brave.com).
//
// Environment variables:
//   BRAVE_SEARCH_API_KEY   (required) subscription token
//   BRAVE_SEARCH_ENDPOINT  (optional) override the API URL, e.g. for a proxy
//   SEARCH_RESULT_COUNT    (optional) results per query, 1-20, default 10
//   SEARCH_TIMEOUT_MS      (optional) per-request timeout, default 10000
//   SEARCH_MAX_RETRIES     (optional) retries on 429/5xx/network errors, default 2

const DEFAULT_ENDPOINT = 'https://api.search.brave.com/res/v1/web/search';
const MAX_QUERY_LENGTH = 400; // Brave rejects longer queries

export class SearchError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message, { cause });
    this.name = 'SearchError';
    this.status = status;
  }
}

function intFromEnv(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function getConfig() {
  const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey) {
    throw new SearchError('BRAVE_SEARCH_API_KEY environment variable is not set');
  }
  return {
    apiKey,
    endpoint: process.env.BRAVE_SEARCH_ENDPOINT?.trim() || DEFAULT_ENDPOINT,
    count: intFromEnv('SEARCH_RESULT_COUNT', 10, 1, 20),
    timeoutMs: intFromEnv('SEARCH_TIMEOUT_MS', 10_000, 1, 120_000),
    maxRetries: intFromEnv('SEARCH_MAX_RETRIES', 2, 0, 5),
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// Brave wraps matched terms in <strong> and HTML-escapes titles.
function cleanText(text) {
  return String(text ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X'
          ? Number.parseInt(e.slice(2), 16)
          : Number.parseInt(e.slice(1), 10);
        return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function retryDelayMs(attempt, retryAfter) {
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  return Math.min(500 * 2 ** attempt, 8_000) + Math.random() * 250;
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });

/**
 * Search the web.
 * @param {string} query
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<Array<{ title: string, url: string }>>}
 */
export async function searchWeb(query, { signal } = {}) {
  if (typeof query !== 'string') {
    throw new TypeError('query must be a string');
  }
  const q = query.trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) return [];

  const { apiKey, endpoint, count, timeoutMs, maxRetries } = getConfig();

  const url = new URL(endpoint);
  url.searchParams.set('q', q);
  url.searchParams.set('count', String(count));

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    signal?.throwIfAborted();
    const requestSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);

    let res;
    try {
      res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': apiKey,
        },
        signal: requestSignal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = new SearchError(
        err?.name === 'TimeoutError'
          ? `Search request timed out after ${timeoutMs}ms`
          : 'Search request failed',
        { cause: err },
      );
      if (attempt < maxRetries) await sleep(retryDelayMs(attempt), signal);
      continue;
    }

    if (res.ok) {
      let data;
      try {
        data = await res.json();
      } catch (err) {
        throw new SearchError('Search service returned invalid JSON', { status: res.status, cause: err });
      }
      const results = Array.isArray(data?.web?.results) ? data.web.results : [];
      const seen = new Set();
      const out = [];
      for (const r of results) {
        if (!isHttpUrl(r?.url) || seen.has(r.url)) continue;
        seen.add(r.url);
        out.push({ title: cleanText(r.title) || r.url, url: r.url });
      }
      return out;
    }

    // Drain the body so the connection can be reused; keep a snippet for errors.
    const body = (await res.text().catch(() => '')).slice(0, 300);
    lastError = new SearchError(
      `Search service responded with HTTP ${res.status}${body ? `: ${body}` : ''}`,
      { status: res.status },
    );

    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable) throw lastError;
    if (attempt < maxRetries) {
      await sleep(retryDelayMs(attempt, res.headers.get('retry-after')), signal);
    }
  }
  throw lastError;
}
