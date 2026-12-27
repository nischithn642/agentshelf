import { randomUUID } from 'node:crypto';

// Sends events to PostHog's capture API with a direct, awaited HTTP request.
// No batching SDK: in a serverless function that is frozen after it resolves,
// a background queue may never flush, so each event is sent before returning.

const DEFAULT_HOST = 'https://us.i.posthog.com';
const TIMEOUT_MS = 3000;
const MAX_ATTEMPTS = 2;

function config() {
  const apiKey = process.env.POSTHOG_API_KEY;
  if (!apiKey) throw new Error('POSTHOG_API_KEY is not set');
  const host = (process.env.POSTHOG_HOST || DEFAULT_HOST).replace(/\/+$/, '');
  return { apiKey, host };
}

async function capture({ distinctId, event, properties }) {
  const { apiKey, host } = config();
  // The same uuid is reused across retries so PostHog deduplicates the event.
  const body = JSON.stringify({
    api_key: apiKey,
    event,
    distinct_id: distinctId,
    properties: { ...properties, $lib: 'custom-serverless' },
    timestamp: new Date().toISOString(),
    uuid: randomUUID(),
  });

  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`${host}/i/v0/e/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return;
      lastError = new Error(`PostHog capture failed: HTTP ${res.status}`);
      // Client errors (bad key, bad payload) won't succeed on retry.
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function trackSignup({ userId, plan }) {
  if (userId === undefined || userId === null || userId === '') {
    throw new Error('trackSignup: userId is required');
  }
  if (!plan) throw new Error('trackSignup: plan is required');

  await capture({
    distinctId: String(userId),
    event: 'signed_up',
    properties: { plan },
  });
}
