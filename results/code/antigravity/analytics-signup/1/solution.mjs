const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';
const DEFAULT_TIMEOUT_MS = 5000;

export async function trackSignup({ userId, plan }) {
  if (typeof userId !== 'string' || userId.trim().length === 0) {
    throw new TypeError('trackSignup requires a non-empty string userId');
  }
  if (typeof plan !== 'string' || plan.trim().length === 0) {
    throw new TypeError('trackSignup requires a non-empty string plan');
  }

  const apiKey = process.env.POSTHOG_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('POSTHOG_API_KEY environment variable is required');
  }

  const rawHost = process.env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_HOST;
  const host = rawHost.replace(/\/+$/, '');
  const url = `${host}/capture/`;

  const parsedTimeout = Number(process.env.POSTHOG_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout > 0
      ? parsedTimeout
      : DEFAULT_TIMEOUT_MS;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      api_key: apiKey,
      event: 'signed_up',
      distinct_id: userId,
      properties: {
        plan,
      },
      timestamp: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    const suffix = details ? `: ${details.slice(0, 200)}` : '';
    throw new Error(
      `Failed to record signed_up event (HTTP ${response.status})${suffix}`
    );
  }
}
