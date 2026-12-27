const MAX_RETRIES = 3;
const ATTEMPT_TIMEOUT_MS = 2000;
const BASE_DELAY_MS = 200;
const MAX_DELAY_MS = 2000;

export class HttpError extends Error {
  constructor(response, body) {
    super(`Request failed with status ${response.status} ${response.statusText}`.trim());
    this.name = 'HttpError';
    this.status = response.status;
    this.headers = response.headers;
    this.body = body;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

// Network failures surface from fetch as TypeError; per-attempt timeouts as TimeoutError.
function isRetryableError(err) {
  return err instanceof TypeError || err?.name === 'TimeoutError';
}

function backoffDelay(attempt, retryAfter) {
  if (retryAfter != null) {
    const seconds = Number(retryAfter);
    const ms = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(ms) && ms >= 0) return Math.min(ms, MAX_DELAY_MS);
  }
  const exp = Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS);
  return exp / 2 + Math.random() * (exp / 2);
}

async function readBody(response) {
  try {
    return await response.text();
  } catch {
    return undefined;
  }
}

export async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    const canRetry = attempt < MAX_RETRIES;
    let response;
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });

      if (response.ok) {
        // Read the body inside the try so a drop or timeout mid-body is retried.
        const text = await response.text();
        return JSON.parse(text);
      }
    } catch (err) {
      if (canRetry && isRetryableError(err)) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      throw err;
    }

    if (canRetry && isRetryableStatus(response.status)) {
      await response.body?.cancel().catch(() => {});
      await sleep(backoffDelay(attempt, response.headers.get('retry-after')));
      continue;
    }

    throw new HttpError(response, await readBody(response));
  }
}
