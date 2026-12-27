function integerSetting(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

export async function searchWeb(query) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new TypeError('query must be a non-empty string.');
  }

  const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey) throw new Error('BRAVE_SEARCH_API_KEY is required.');

  const count = integerSetting('SEARCH_MAX_RESULTS', 10, 1, 20);
  const timeout = integerSetting('SEARCH_TIMEOUT_MS', 10000, 1, 120000);
  const endpoint = new URL('https://api.search.brave.com/res/v1/web/search');
  endpoint.searchParams.set('q', query.trim());
  endpoint.searchParams.set('count', String(count));

  const signal = AbortSignal.timeout(timeout);
  let response;
  let data;
  try {
    response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
      signal,
      redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      const error = new Error(`Web search failed (HTTP ${response.status}).`);
      error.status = response.status;
      throw error;
    }
    data = await response.json();
  } catch (error) {
    if (signal.aborted) throw new Error(`Web search timed out after ${timeout} ms.`);
    if (response && !response.ok) throw error;
    if (error instanceof SyntaxError) throw new Error('Web search returned invalid JSON.');
    throw new Error('Web search request failed.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data) || data.error) {
    throw new Error('Web search returned an invalid response.');
  }
  // Brave can omit the web section when there are no web results.
  const results = data.web === undefined ? [] : data.web?.results;
  if (!Array.isArray(results)) {
    throw new Error('Web search returned an invalid results list.');
  }

  const seen = new Set();
  const output = [];
  for (const result of results) {
    if (typeof result?.title !== 'string' || !result.title.trim() || typeof result.url !== 'string') continue;
    let url;
    try {
      url = new URL(result.url);
    } catch {
      continue;
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    output.push({ title: result.title.trim(), url: url.href });
    if (output.length === count) break;
  }
  return output;
}
