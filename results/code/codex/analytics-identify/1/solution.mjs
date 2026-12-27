const endpoints = {
  US: 'https://api.mixpanel.com/engage',
  EU: 'https://api-eu.mixpanel.com/engage',
  IN: 'https://api-in.mixpanel.com/engage',
};

export async function identifyUser({ userId, email, company }) {
  for (const [name, value] of Object.entries({ userId, email, company })) {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new TypeError(`${name} must be a non-empty string`);
    }
  }

  const token = process.env.MIXPANEL_PROJECT_TOKEN?.trim();
  if (!token) {
    throw new Error('MIXPANEL_PROJECT_TOKEN is required');
  }

  const region = (process.env.MIXPANEL_REGION ?? 'US').trim().toUpperCase();
  if (!Object.hasOwn(endpoints, region)) {
    throw new Error('MIXPANEL_REGION must be US, EU, or IN');
  }

  const timeoutMs = Number(process.env.MIXPANEL_TIMEOUT_MS ?? 10000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) {
    throw new Error('MIXPANEL_TIMEOUT_MS must be an integer from 1 to 2147483647');
  }

  const url = new URL(endpoints[region]);
  url.searchParams.set('verbose', '1');
  url.searchParams.set('ip', '0');

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify([
      {
        $token: token,
        $distinct_id: userId,
        $set: { userId, $email: email, company },
      },
    ]),
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Mixpanel profile update failed (HTTP ${response.status})`);
  }

  const result = await response.json();
  if (result?.status !== 1) {
    throw new Error('Mixpanel rejected the profile update');
  }
}
