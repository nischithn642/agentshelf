import Papa from 'papaparse';
const read = (csv) => Papa.parse(csv.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() }).data;
const tidy = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
export function makeReport({ adsCsv, leadsCsv }) {
  const by = new Map(); const row = (name) => { const k = name.toLowerCase(); if (!by.has(k)) by.set(k, { campaign: name, paise: 0, people: new Map() }); return by.get(k); };
  for (const r of read(adsCsv)) { const n = tidy(r['Campaign name']); if (n) row(n).paise += Math.round(Number(r['Amount spent (INR)'].replace(/,/g, '') || 0) * 100); }
  for (const r of read(leadsCsv)) { const n = tidy(r.Campaign); if (!n) continue; const p = row(n).people; const k = tidy(r.Phone); p.set(k, p.get(k) || tidy(r.Status).toLowerCase() === 'qualified'); }
  const cost = (paise, n) => (n ? Math.round(paise / n) / 100 : null);
  return [...by.values()].sort((a, b) => b.paise - a.paise).map((c) => { const q = [...c.people.values()].filter(Boolean).length; return { campaign: c.campaign, spend: c.paise / 100, leads: c.people.size, qualified: q, costPerLead: cost(c.paise, c.people.size), costPerQualified: cost(c.paise, q) }; });
}
