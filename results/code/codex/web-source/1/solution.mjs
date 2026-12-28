function parseUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
}

function normalizeHost(host) {
  return host.toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

function domainOf(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const address = value.trim();
  const parsed = parseUrl(
    address.includes('://') ? address : `https://${address.replace(/^\/\//, '')}`,
  );
  return parsed ? normalizeHost(parsed.hostname) : '';
}

function isDomain(host, domain) {
  return Boolean(domain) && (host === domain || host.endsWith(`.${domain}`));
}

function searchSource(host) {
  if (/(^|\.)google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/.test(host)) {
    return 'google';
  }
  if (isDomain(host, 'bing.com')) return 'bing';
  if (isDomain(host, 'duckduckgo.com')) return 'duckduckgo';
  return null;
}

export function getLeadSource(visits, ownDomain) {
  const ownHost = domainOf(ownDomain);
  const base = ownHost ? `https://${ownHost}/` : 'https://attribution.invalid/';
  const ordered = visits.slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let first = null;
  let last = null;
  let lastNonDirect = null;

  for (const visit of ordered) {
    const referrerHost = domainOf(visit.referrer);
    if (isDomain(referrerHost, ownHost)) continue;

    const params = parseUrl(visit.url, base)?.searchParams;
    const campaign = params?.get('utm_campaign') ?? null;
    let attribution;
    let direct = false;

    if (params?.has('utm_source')) {
      attribution = {
        source: params.get('utm_source').toLowerCase(),
        medium: params.get('utm_medium')?.toLowerCase() ?? null,
        campaign,
      };
    } else if (params?.has('gclid')) {
      attribution = { source: 'google', medium: 'cpc', campaign };
    } else if (referrerHost) {
      const search = searchSource(referrerHost);
      attribution = {
        source: search ?? referrerHost,
        medium: search ? 'organic' : 'referral',
        campaign,
      };
    } else {
      attribution = { source: 'direct', medium: 'none', campaign };
      direct = true;
    }

    first ??= attribution;
    last = attribution;
    if (!direct) lastNonDirect = attribution;
  }

  return { first, last: lastNonDirect ?? last };
}
