// Daily ad spend vs. CRM leads report.

// RFC 4180 CSV parser: handles quoted fields, escaped quotes, embedded
// newlines/commas, CRLF line endings and a leading BOM.
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

const normHeader = (h) => h.trim().replace(/\s+/g, ' ').toLowerCase();

function toRecords(text, required) {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map(normHeader);
  const index = {};
  for (const col of required) {
    const i = names.indexOf(normHeader(col));
    if (i === -1) throw new Error(`CSV is missing required column "${col}"`);
    index[col] = i;
  }
  return rows.map((r) => {
    const rec = {};
    for (const col of required) rec[col] = r[index[col]] ?? '';
    return rec;
  });
}

const cleanName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const campaignKey = (s) => cleanName(s).toLowerCase();

// Parses amounts like "1,23,456.50", "₹ 1,234", "(12.00)" into integer paise.
function parsePaise(value) {
  let s = String(value ?? '').trim();
  if (s === '' || s === '-') return 0;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[^0-9.\-]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return 0;
  const [int = '0', frac = ''] = s.split('.');
  const paise = Number(int || '0') * 100 + Math.round(Number(`0.${frac || '0'}`) * 100);
  return negative ? -paise : paise;
}

// Normalises phone numbers so "+91 98765-43210", "098765 43210" and
// "9876543210" are the same person. Non-Indian numbers keep all digits.
function phoneKey(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const divide = (paise, count) => (count > 0 ? round2(paise / 100 / count) : null);

export function makeReport({ adsCsv, leadsCsv }) {
  const campaigns = new Map(); // key -> { campaign, paise, phones: Map<phone, qualified> }
  const entry = (rawName) => {
    const key = campaignKey(rawName);
    let c = campaigns.get(key);
    if (!c) {
      c = { campaign: cleanName(rawName), paise: 0, phones: new Map() };
      campaigns.set(key, c);
    }
    return c;
  };

  for (const rec of toRecords(adsCsv, ['Campaign name', 'Amount spent (INR)'])) {
    // The summary/total row has no campaign name.
    if (!campaignKey(rec['Campaign name'])) continue;
    entry(rec['Campaign name']).paise += parsePaise(rec['Amount spent (INR)']);
  }

  for (const rec of toRecords(leadsCsv, ['Phone', 'Campaign', 'Status'])) {
    if (!campaignKey(rec.Campaign)) continue;
    const phone = phoneKey(rec.Phone);
    if (!phone) continue;
    const c = entry(rec.Campaign);
    const qualified = rec.Status.trim().toLowerCase() === 'qualified';
    c.phones.set(phone, (c.phones.get(phone) ?? false) || qualified);
  }

  return [...campaigns.values()]
    .map(({ campaign, paise, phones }) => {
      const leads = phones.size;
      let qualified = 0;
      for (const q of phones.values()) if (q) qualified++;
      return {
        campaign,
        spend: paise / 100,
        leads,
        qualified,
        costPerLead: divide(paise, leads),
        costPerQualified: divide(paise, qualified),
      };
    })
    .sort((a, b) => b.spend - a.spend || a.campaign.localeCompare(b.campaign));
}
