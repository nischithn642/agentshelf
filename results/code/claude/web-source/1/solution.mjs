const DIRECT = Object.freeze({ source: 'direct', medium: 'none', campaign: null });

function parseUrl(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  try {
    return new URL(text);
  } catch {
    // Tolerate addresses without a scheme, e.g. "example.com/page".
    try {
      return new URL(`https://${text}`);
    } catch {
      return null;
    }
  }
}

function normalizeHost(host) {
  return String(host || '')
    .trim()
    .toLowerCase()
    .replace(/\.+$/, '')
    .replace(/^www\./, '');
}

function normalizeDomain(domain) {
  if (typeof domain !== 'string' || !domain.trim()) return '';
  const text = domain.trim();
  const parsed = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? parseUrl(text) : parseUrl(`https://${text}`);
  return normalizeHost(parsed ? parsed.hostname : text);
}

function isSameOrSubdomain(host, domain) {
  return Boolean(domain) && (host === domain || host.endsWith(`.${domain}`));
}

function searchEngine(host) {
  if (/^(?:[a-z0-9-]+\.)*google\.(?:[a-z]{2,3})(?:\.[a-z]{2})?$/.test(host)) return 'google';
  if (/^(?:[a-z0-9-]+\.)*bing\.com$/.test(host)) return 'bing';
  if (/^(?:[a-z0-9-]+\.)*duckduckgo\.com$/.test(host)) return 'duckduckgo';
  return null;
}

function param(searchParams, name) {
  const value = searchParams.get(name);
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function referrerHost(visit) {
  const ref = parseUrl(visit && visit.referrer);
  return ref ? normalizeHost(ref.hostname) : '';
}

function classify(visit) {
  const page = parseUrl(visit && visit.url);
  const params = page ? page.searchParams : new URLSearchParams();

  const utmSource = param(params, 'utm_source');
  if (utmSource) {
    const medium = param(params, 'utm_medium');
    return {
      source: utmSource.toLowerCase(),
      medium: medium ? medium.toLowerCase() : null,
      campaign: param(params, 'utm_campaign'),
    };
  }

  if (param(params, 'gclid')) {
    return { source: 'google', medium: 'cpc', campaign: null };
  }

  const host = referrerHost(visit);
  if (!host) return { ...DIRECT };

  const engine = searchEngine(host);
  if (engine) return { source: engine, medium: 'organic', campaign: null };

  return { source: host, medium: 'referral', campaign: null };
}

function timeOf(visit) {
  const t = Date.parse(visit && visit.at);
  return Number.isNaN(t) ? Infinity : t;
}

export function getLeadSource(visits, ownDomain) {
  const domain = normalizeDomain(ownDomain);
  const list = Array.isArray(visits) ? visits : [];

  const touches = list
    .map((visit, index) => ({ visit, index, time: timeOf(visit) }))
    .filter(({ visit }) => visit && !isSameOrSubdomain(referrerHost(visit), domain))
    .sort((a, b) => (a.time === b.time ? a.index - b.index : a.time < b.time ? -1 : 1))
    .map(({ visit }) => classify(visit));

  if (touches.length === 0) {
    return { first: { ...DIRECT }, last: { ...DIRECT } };
  }

  const first = touches[0];
  const nonDirect = touches.filter((t) => t.medium !== 'none' || t.source !== 'direct');
  const last = nonDirect.length ? nonDirect[nonDirect.length - 1] : touches[touches.length - 1];

  return { first: { ...first }, last: { ...last } };
}
