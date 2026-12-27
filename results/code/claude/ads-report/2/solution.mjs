// Daily ad spend vs. CRM leads report.

// RFC 4180 CSV parser: quoted fields, escaped quotes, embedded newlines, CRLF, BOM.
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop fully blank lines.
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function toRecords(text, required, source) {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const index = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  const cols = {};
  for (const name of required) {
    const i = index.get(name.toLowerCase());
    if (i === undefined) throw new Error(`${source}: missing column "${name}"`);
    cols[name] = i;
  }
  return body.map((cells, n) => {
    const rec = { _line: n + 2 };
    for (const name of required) rec[name] = cells[cols[name]] ?? '';
    return rec;
  });
}

const displayName = (s) => s.trim().replace(/\s+/g, ' ');
const campaignKey = (s) => displayName(s.normalize('NFKC')).toLowerCase();

function parseAmount(raw, line) {
  // Handles Indian grouping (1,23,456.50), currency symbols and blanks.
  const cleaned = String(raw).replace(/[,\s₹]|INR/gi, '');
  if (cleaned === '' || cleaned === '-') return 0;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) {
    throw new Error(`adsCsv line ${line}: invalid amount "${raw}"`);
  }
  return value;
}

function normalizePhone(raw) {
  let digits = String(raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const ratio = (spend, count) => (count > 0 ? round2(spend / count) : null);

export function makeReport({ adsCsv, leadsCsv }) {
  const campaigns = new Map();
  const get = (rawName) => {
    const key = campaignKey(rawName);
    let c = campaigns.get(key);
    if (!c) {
      c = { campaign: displayName(rawName), spend: 0, phones: new Map() };
      campaigns.set(key, c);
    }
    return c;
  };

  for (const r of toRecords(adsCsv, ['Campaign name', 'Amount spent (INR)'], 'adsCsv')) {
    // Rows without a campaign name (e.g. Meta's trailing total row) are skipped.
    if (!r['Campaign name'].trim()) continue;
    get(r['Campaign name']).spend += parseAmount(r['Amount spent (INR)'], r._line);
  }

  for (const r of toRecords(leadsCsv, ['Phone', 'Campaign', 'Status'], 'leadsCsv')) {
    const phone = normalizePhone(r.Phone);
    if (!phone || !r.Campaign.trim()) continue;
    const c = get(r.Campaign);
    const qualified = r.Status.trim().toLowerCase() === 'qualified';
    c.phones.set(phone, (c.phones.get(phone) ?? false) || qualified);
  }

  return [...campaigns.values()]
    .map(({ campaign, spend, phones }) => {
      const leads = phones.size;
      let qualified = 0;
      for (const q of phones.values()) if (q) qualified++;
      const total = round2(spend);
      return {
        campaign,
        spend: total,
        leads,
        qualified,
        costPerLead: ratio(total, leads),
        costPerQualified: ratio(total, qualified),
      };
    })
    .sort((a, b) => b.spend - a.spend || b.leads - a.leads || a.campaign.localeCompare(b.campaign));
}
