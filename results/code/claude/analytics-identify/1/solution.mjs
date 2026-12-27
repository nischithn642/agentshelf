// Identifies users in PostHog via its HTTP capture API.
// Config (env):
//   POSTHOG_API_KEY     project API key (required)
//   POSTHOG_HOST        defaults to https://us.i.posthog.com
//   POSTHOG_TIMEOUT_MS  request timeout, defaults to 10000

const DEFAULT_HOST = 'https://us.i.posthog.com';
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 3;

function getConfig() {
  const apiKey = process.env.POSTHOG_API_KEY;
  if (!apiKey) {
    throw new Error('POSTHOG_API_KEY is not set');
  }
  const host = (process.env.POSTHOG_HOST || DEFAULT_HOST).replace(/\/+$/, '');
  const timeoutMs = Number(process.env.POSTHOG_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  return { apiKey, host, timeoutMs };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function identifyUser({ userId, email, company } = {}) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    throw new TypeError('identifyUser: userId is required');
  }

  const { apiKey, host, timeoutMs } = getConfig();

  const $set = {};
  if (email != null) $set.email = email;
  if (company != null) $set.company = company;

  const body = JSON.stringify({
    api_key: apiKey,
    event: '$identify',
    distinct_id: String(userId),
    timestamp: new Date().toISOString(),
    properties: { $set, $lib: 'custom-node' },
  });

  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`${host}/capture/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return;

      const text = await res.text().catch(() => '');
      lastError = new Error(`PostHog identify failed: ${res.status} ${text}`.trim());
      // Client errors (other than rate limiting) won't succeed on retry.
      if (res.status < 500 && res.status !== 429) throw lastError;
    } catch (err) {
      if (err === lastError) throw err;
      lastError = err;
    }
    if (attempt < MAX_ATTEMPTS) await sleep(200 * 2 ** (attempt - 1));
  }
  throw lastError;
}
