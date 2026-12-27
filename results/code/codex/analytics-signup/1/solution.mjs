export async function trackSignup({ userId, plan }) {
  if (typeof userId !== 'string' || !userId.trim() || userId.length > 200) {
    throw new TypeError('userId must be a nonempty string of at most 200 characters');
  }
  if (typeof plan !== 'string' || !plan.trim()) {
    throw new TypeError('plan must be a nonempty string');
  }

  const apiKey = process.env.POSTHOG_API_KEY?.trim();
  const host = process.env.POSTHOG_HOST?.trim();
  if (!apiKey || !host) {
    throw new Error('POSTHOG_API_KEY and POSTHOG_HOST must be configured');
  }

  const endpoint = new URL(host);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
    throw new Error('POSTHOG_HOST must be an HTTPS URL without credentials');
  }
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, '')}/i/v0/e/`;
  endpoint.search = '';
  endpoint.hash = '';

  const timeoutMs = Number(process.env.POSTHOG_TIMEOUT_MS ?? 5000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) {
    throw new Error('POSTHOG_TIMEOUT_MS must be a positive integer up to 2147483647');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      api_key: apiKey,
      event: 'signed_up',
      distinct_id: userId,
      properties: { plan },
      timestamp: new Date().toISOString(),
    }),
  });

  await response.text();
  if (!response.ok) {
    throw new Error(`PostHog capture failed (HTTP ${response.status})`);
  }
}
