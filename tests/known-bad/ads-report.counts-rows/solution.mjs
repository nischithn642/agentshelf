const Papa = { parse(csv) { // a small reader, so this file needs no package
  const rows = [[]]; let cell = '', quoted = false;
  for (const c of csv.replace(/\r/g, '')) { if (c === '"') quoted = !quoted; else if (c === ',' && !quoted) { rows.at(-1).push(cell); cell = ''; } else if (c === '\n' && !quoted) { rows.at(-1).push(cell); cell = ''; rows.push([]); } else cell += c; }
  const [head, ...rest] = rows.filter((r) => r.length > 1); return { data: rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))) };
} };
const read = (csv) => Papa.parse(csv.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() }).data;
const tidy = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
export function makeReport({ adsCsv, leadsCsv }) {
  const by = new Map(); const row = (name) => { const k = name.toLowerCase(); if (!by.has(k)) by.set(k, { campaign: name, paise: 0, people: new Map() }); return by.get(k); };
  for (const r of read(adsCsv)) { const n = tidy(r['Campaign name']); if (n) row(n).paise += Math.round(Number(r['Amount spent (INR)'].replace(/,/g, '') || 0) * 100); }
  for (const r of read(leadsCsv)) { const n = tidy(r.Campaign); if (!n) continue; const p = row(n).people; const k = `${tidy(r.Phone)} ${tidy(r.Status)}`; p.set(k, p.get(k) || tidy(r.Status).toLowerCase() === 'qualified'); }
  const cost = (paise, n) => (n ? Math.round(paise / n) / 100 : null);
  return [...by.values()].sort((a, b) => b.paise - a.paise).map((c) => { const q = [...c.people.values()].filter(Boolean).length; return { campaign: c.campaign, spend: c.paise / 100, leads: c.people.size, qualified: q, costPerLead: cost(c.paise, c.people.size), costPerQualified: cost(c.paise, q) }; });
}
