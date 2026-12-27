const DEFAULT_BASE_URL = "https://api.search.brave.com/res/v1/web/search";
const DEFAULT_COUNT = 10;
const MAX_COUNT = 20;
const DEFAULT_TIMEOUT_MS = 10_000;

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export async function searchWeb(query, options = {}) {
  if (typeof query !== "string" || query.trim() === "") {
    throw new TypeError("query must be a non-empty string");
  }

  const apiKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("BRAVE_SEARCH_API_KEY environment variable is required");
  }

  const baseUrl = process.env.BRAVE_SEARCH_BASE_URL?.trim() || DEFAULT_BASE_URL;
  const envTimeout = parsePositiveInt(process.env.BRAVE_SEARCH_TIMEOUT_MS, DEFAULT_TIMEOUT_MS);
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : envTimeout;

  const requestedCount =
    typeof options.count === "number" && Number.isFinite(options.count)
      ? Math.trunc(options.count)
      : DEFAULT_COUNT;
  const count = Math.min(Math.max(requestedCount, 1), MAX_COUNT);

  const url = new URL(baseUrl);
  url.searchParams.set("q", query.trim());
  url.searchParams.set("count", String(count));

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
    signal,
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 500).trim();
    const message = detail
      ? `Brave Search API request failed (${response.status}): ${detail}`
      : `Brave Search API request failed (${response.status})`;
    throw new Error(message);
  }

  const data = await response.json();
  const rawResults = data?.web?.results;
  if (!Array.isArray(rawResults)) {
    return [];
  }

  return rawResults
    .filter(
      (item) =>
        item &&
        typeof item.title === "string" &&
        item.title.trim() !== "" &&
        typeof item.url === "string" &&
        isHttpUrl(item.url),
    )
    .map((item) => ({
      title: item.title.trim(),
      url: item.url,
    }));
}
