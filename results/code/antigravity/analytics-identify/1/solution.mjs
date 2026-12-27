const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';
const REQUEST_TIMEOUT_MS = 10_000;

export async function identifyUser({ userId, email, company } = {}) {
  const apiKey = process.env.POSTHOG_API_KEY;
  if (!apiKey) {
    throw new Error('Missing required environment variable: POSTHOG_API_KEY');
  }

  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new TypeError('userId must be a non-empty string');
  }

  const host = (process.env.POSTHOG_HOST || DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');

  const personProperties = {};
  if (email !== undefined) personProperties.email = email;
  if (company !== undefined) personProperties.company = company;

  const response = await fetch(`${host}/capture/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      api_key: apiKey,
      event: '$identify',
      distinct_id: userId,
      properties: {
        $set: personProperties,
      },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `PostHog identify failed with status ${response.status}${body ? `: ${body}` : ''}`,
    );
  }
}
