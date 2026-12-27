const SEARCH_ENGINES = [
  { name: 'google', test: (host) => /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) },
  { name: 'bing', test: (host) => host === 'bing.com' || host.endsWith('.bing.com') },
  { name: 'duckduckgo', test: (host) => host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com') },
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
  return String(host || '').trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

function normalizeOwnDomain(ownDomain) {
  const parsed = parseUrl(ownDomain);
  return normalizeHost(parsed ? parsed.hostname : ownDomain);
}

function isOwnHost(host, ownDomain) {
  if (!ownDomain || !host) return false;
  return host === ownDomain || host.endsWith(`.${ownDomain}`);
}

function param(params, name) {
  const value = params?.get(name);
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function classify(visit) {
  const params = parseUrl(visit.url)?.searchParams;

  const utmSource = param(params, 'utm_source');
  if (utmSource) {
    const medium = param(params, 'utm_medium');
    return {
      source: utmSource.toLowerCase(),
      medium: medium ? medium.toLowerCase() : null,
      campaign: param(params, 'utm_campaign'),
    };
  }

  if (params?.has('gclid')) {
    return { source: 'google', medium: 'cpc', campaign: null };
  }

  const referrer = parseUrl(visit.referrer);
  const host = referrer && normalizeHost(referrer.hostname);
  if (!host) return { source: 'direct', medium: 'none', campaign: null };

  const engine = SEARCH_ENGINES.find((e) => e.test(host));
  if (engine) return { source: engine.name, medium: 'organic', campaign: null };

  return { source: host, medium: 'referral', campaign: null };
}

function timeOf(visit) {
  const t = Date.parse(visit?.at);
  return Number.isNaN(t) ? Infinity : t;
}

export function getLeadSource(visits, ownDomain) {
  const own = normalizeOwnDomain(ownDomain);

  const touches = (Array.isArray(visits) ? visits : [])
    .filter((v) => v && typeof v === 'object')
    .map((visit, index) => ({ visit, index, time: timeOf(visit) }))
    .filter(({ visit }) => {
      const ref = parseUrl(visit.referrer);
      return !(ref && isOwnHost(normalizeHost(ref.hostname), own));
    })
    .sort((a, b) => (a.time === b.time ? a.index - b.index : a.time < b.time ? -1 : 1))
    .map(({ visit }) => classify(visit));

  if (touches.length === 0) return { first: null, last: null };

  const nonDirect = touches.filter((t) => t.source !== 'direct' || t.medium !== 'none');
  return {
    first: touches[0],
    last: nonDirect.length ? nonDirect[nonDirect.length - 1] : touches[touches.length - 1],
  };
}
