const phoneOf = (p) => { const d = String(p ?? '').replace(/\D/g, '').replace(/^0+/, ''); const n = d.length === 12 && d.startsWith('91') ? d.slice(2) : d; return /^[6-9]\d{9}$/.test(n) ? `+91${n}` : null; };
const mailOf = (e) => String(e ?? '').trim().toLowerCase() || null;
export function mergeLeads(leads) {
  const rows = leads.map((l) => ({ ...l, name: String(l.name ?? '').trim() || null, phone: phoneOf(l.phone), email: mailOf(l.email) })).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const parent = rows.map((_, i) => i); const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const seen = new Map();
  rows.forEach((r, i) => { for (const k of [r.phone ?? r.email]) { if (!k) continue; if (seen.has(k)) { const [a, b] = [root(i), root(seen.get(k))]; parent[Math.max(a, b)] = Math.min(a, b); } else seen.set(k, i); } });
  const people = new Map();
  rows.forEach((r, i) => { const k = root(i); if (!people.has(k)) people.set(k, []); people.get(k).push(r); });
  return [...people.values()].map((g) => { const pick = (k) => g.find((r) => r[k])?.[k] ?? null; return { ids: g.map((r) => r.id), name: pick('name'), phone: pick('phone'), email: pick('email'), sources: [...new Set(g.map((r) => r.source))], createdAt: g[0].createdAt }; });
}
