const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "text-embedding-3-small";
const DEFAULT_BATCH_SIZE = 100;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 3;

function getConfig() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing OPENAI_API_KEY environment variable.");
  }

  const rawBaseUrl = (
    process.env.EMBEDDING_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    DEFAULT_BASE_URL
  ).trim();
  const baseUrl = rawBaseUrl.replace(/\/+$/, "");

  const model = process.env.EMBEDDING_MODEL?.trim() || DEFAULT_MODEL;

  const rawDimensions = process.env.EMBEDDING_DIMENSIONS?.trim();
  let dimensions;
  if (rawDimensions) {
    const parsed = Number(rawDimensions);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(
        `Invalid EMBEDDING_DIMENSIONS value: "${rawDimensions}". Expected a positive integer.`
      );
    }
    dimensions = parsed;
  }

  return {
    apiKey,
    endpoint: `${baseUrl}/embeddings`,
    model,
    dimensions,
  };
}

function validateInput(texts) {
  if (!Array.isArray(texts)) {
    throw new TypeError("embed(texts) expects an array of strings.");
  }
  for (let i = 0; i < texts.length; i++) {
    if (typeof texts[i] !== "string") {
      throw new TypeError(`Expected string at index ${i}, got ${typeof texts[i]}.`);
    }
  }
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function getRetryDelayMs(attempt, retryAfterHeader) {
  if (retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 30_000);
    }
  }
  const baseDelay = 500 * 2 ** attempt;
  const jitter = Math.random() * 250;
  return Math.min(baseDelay + jitter, 15_000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBatchEmbeddings(batch, config) {
  const payload = {
    model: config.model,
    input: batch,
  };
  if (config.dimensions !== undefined) {
    payload.dimensions = config.dimensions;
  }

  let lastError;

  for (let attempt = 0; attempt <= DEFAULT_MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(config.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => "");
        let detail = errorBody.slice(0, 500);
        try {
          const parsed = JSON.parse(errorBody);
          if (parsed?.error?.message) {
            detail = parsed.error.message;
          }
        } catch {
          // Keep raw truncated text
        }

        const error = new Error(
          `Embedding API request failed (${response.status}): ${detail || response.statusText}`
        );

        if (isRetryableStatus(response.status) && attempt < DEFAULT_MAX_RETRIES) {
          lastError = error;
          const delay = getRetryDelayMs(attempt, response.headers.get("retry-after"));
          await sleep(delay);
          continue;
        }
        throw error;
      }

      const json = await response.json();
      if (!json || !Array.isArray(json.data) || json.data.length !== batch.length) {
        throw new Error(
          `Unexpected embedding response: expected ${batch.length} items, received ${
            Array.isArray(json?.data) ? json.data.length : "invalid payload"
          }.`
        );
      }

      const ordered = new Array(batch.length);
      for (const item of json.data) {
        if (
          !item ||
          !Number.isInteger(item.index) ||
          item.index < 0 ||
          item.index >= batch.length ||
          !Array.isArray(item.embedding)
        ) {
          throw new Error("Invalid embedding item format in API response.");
        }
        ordered[item.index] = item.embedding;
      }

      return ordered;
    } catch (error) {
      const isNetworkOrTimeout =
        error?.name === "TimeoutError" ||
        error?.name === "AbortError" ||
        error instanceof TypeError;

      if (isNetworkOrTimeout && attempt < DEFAULT_MAX_RETRIES) {
        lastError = error;
        await sleep(getRetryDelayMs(attempt, null));
        continue;
      }
      throw error;
    }
  }

  throw lastError ?? new Error("Embedding API request failed after retries.");
}

export async function embed(texts) {
  validateInput(texts);
  if (texts.length === 0) {
    return [];
  }

  const config = getConfig();
  const results = new Array(texts.length);

  for (let start = 0; start < texts.length; start += DEFAULT_BATCH_SIZE) {
    const batch = texts.slice(start, start + DEFAULT_BATCH_SIZE);
    const embeddings = await fetchBatchEmbeddings(batch, config);
    for (let i = 0; i < embeddings.length; i++) {
      results[start + i] = embeddings[i];
    }
  }

  return results;
}
