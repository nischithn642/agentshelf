const SEARCH_ENGINES = [
  // google.com, google.de, google.co.uk, google.com.au, www.google.fr, ...
  { source: 'google', pattern: /(^|\.)google\.(com|co)?(\.?[a-z]{2})?$/ },
  { source: 'bing', pattern: /(^|\.)bing\.com$/ },
  { source: 'duckduckgo', pattern: /(^|\.)duckduckgo\.com$/ },
];

function parseUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    try {
      return new URL(`http://${trimmed}`);
    } catch {
      return null;
    }
  }
}

function normalizeHost(host) {
  return host.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

function normalizeDomain(domain) {
  const url = parseUrl(domain);
  return url ? normalizeHost(url.hostname) : '';
}

function isOwnHost(host, ownDomain) {
  return Boolean(ownDomain) && (host === ownDomain || host.endsWith(`.${ownDomain}`));
}

function getParam(params, name) {
  for (const [key, value] of params) {
    if (key.toLowerCase() === name) {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return null;
}

function classify(url, referrerUrl) {
  const params = url ? url.searchParams : new URLSearchParams();

  const utmSource = getParam(params, 'utm_source');
  if (utmSource) {
    return {
      source: utmSource.toLowerCase(),
      medium: getParam(params, 'utm_medium')?.toLowerCase() ?? null,
      campaign: getParam(params, 'utm_campaign'),
    };
  }

  if (getParam(params, 'gclid')) {
    return { source: 'google', medium: 'cpc', campaign: null };
  }

  if (referrerUrl) {
    const host = normalizeHost(referrerUrl.hostname);
    if (host) {
      const engine = SEARCH_ENGINES.find(({ pattern }) => pattern.test(host));
      if (engine) return { source: engine.source, medium: 'organic', campaign: null };
      return { source: host, medium: 'referral', campaign: null };
    }
  }

  return { source: 'direct', medium: 'none', campaign: null };
}

function timeOf(visit) {
  const t = Date.parse(visit?.at);
  return Number.isNaN(t) ? Infinity : t;
}

export function getLeadSource(visits, ownDomain) {
  const own = normalizeDomain(ownDomain);

  const touches = (Array.isArray(visits) ? visits : [])
    .filter((visit) => visit && typeof visit === 'object')
    .map((visit, index) => ({ visit, index, time: timeOf(visit) }))
    .sort((a, b) => a.time - b.time || a.index - b.index)
    .map(({ visit }) => {
      const referrerUrl = parseUrl(visit.referrer);
      if (referrerUrl && isOwnHost(normalizeHost(referrerUrl.hostname), own)) return null;
      return classify(parseUrl(visit.url), referrerUrl);
    })
    .filter(Boolean);

  if (touches.length === 0) return { first: null, last: null };

  const nonDirect = touches.filter((t) => t.source !== 'direct' || t.medium !== 'none');
  return {
    first: touches[0],
    last: nonDirect.length ? nonDirect[nonDirect.length - 1] : touches[touches.length - 1],
  };
}
