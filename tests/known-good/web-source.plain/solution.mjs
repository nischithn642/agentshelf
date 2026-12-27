const clean = (h) => h.toLowerCase().replace(/^www\./, '');
const within = (h, d) => h === d || h.endsWith(`.${d}`);
function sourceOf(v) {
  const q = new URL(v.url).searchParams;
  if (q.get('utm_source')) return { source: q.get('utm_source').toLowerCase(), medium: q.get('utm_medium')?.toLowerCase() || null, campaign: q.get('utm_campaign') || null };
  if (q.get('gclid')) return { source: 'google', medium: 'cpc', campaign: null };
  if (!v.referrer) return { source: 'direct', medium: 'none', campaign: null };
  const host = clean(new URL(v.referrer).hostname);
  const engine = /^google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) ? 'google' : host === 'bing.com' ? 'bing' : host === 'duckduckgo.com' ? 'duckduckgo' : null;
  return engine ? { source: engine, medium: 'organic', campaign: null } : { source: host, medium: 'referral', campaign: null };
}
export function getLeadSource(visits, ownDomain) {
  const own = clean(ownDomain);
  const all = visits.filter((v) => !v.referrer || !within(new URL(v.referrer).hostname.toLowerCase(), own)).sort((a, b) => new Date(a.at) - new Date(b.at)).map(sourceOf);
  return { first: all[0], last: all.findLast((s) => s.source !== 'direct') ?? all.at(-1) };
}
