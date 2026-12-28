import { setTimeout as sleep } from 'node:timers/promises';

export async function getJson(url) {
  const target = new URL(url);
  if (!['http:', 'https:'].includes(target.protocol)) {
    throw new TypeError('getJson requires an HTTP or HTTPS URL');
  }

  const baseDelay = Number(process.env.GET_JSON_RETRY_DELAY_MS ?? 100);
  if (!Number.isFinite(baseDelay) || baseDelay <= 0 || baseDelay > 1000) {
    throw new RangeError('GET_JSON_RETRY_DELAY_MS must be greater than 0 and at most 1000');
  }

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort(new DOMException('Request exceeded 2000 ms', 'TimeoutError'));
    }, 2000);

    try {
      const response = await fetch(target, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} ${response.statusText}`);
        error.status = response.status;
        // Release the connection without waiting for an error response body.
        void response.body?.cancel().catch(() => {});
        throw error;
      }

      return await response.json();
    } catch (error) {
      const retryable = error.status !== undefined
        ? error.status === 429 || (error.status >= 500 && error.status <= 599)
        : controller.signal.aborted || error instanceof TypeError;

      if (!retryable || attempt === 3) {
        throw error;
      }
    } finally {
      clearTimeout(timeout);
    }

    await sleep(baseDelay * 2 ** attempt);
  }
}
