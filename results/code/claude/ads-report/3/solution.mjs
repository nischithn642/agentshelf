// Daily ad spend vs. CRM leads report.

// RFC 4180 CSV parser: quoted fields, escaped quotes, commas/newlines inside quotes,
// CRLF or LF line endings, and a leading BOM (Excel/Meta exports often have one).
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

  // Drop blank lines.
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function toRecords(text, required, label) {
  const [header, ...body] = parseCsv(text);
  if (!header) return [];
  const index = new Map(header.map((h, i) => [h.trim().toLowerCase(), i]));
  const cols = {};
  for (const name of required) {
    const i = index.get(name.toLowerCase());
    if (i === undefined) throw new Error(`${label}: missing column "${name}"`);
    cols[name] = i;
  }
  return body.map((r, n) => {
    const rec = { _line: n + 2 };
    for (const name of required) rec[name] = (r[cols[name]] ?? '').trim();
    return rec;
  });
}

// Campaign names are matched ignoring case and surrounding/repeated whitespace.
export function campaignKey(name) {
  return String(name).trim().replace(/\s+/g, ' ').toLowerCase();
}

// Same person may be written as "+91 98765 43210", "098765-43210" or "9876543210".
export function phoneKey(phone) {
  let digits = String(phone).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

// Parses amounts such as "1,23,456.50" or "₹ 500" into integer paise to avoid float drift.
function parsePaise(value, line) {
  const cleaned = value.replace(/[,\s₹]/g, '').replace(/^INR/i, '');
  if (cleaned === '' || cleaned === '-') return 0;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error(`ads CSV line ${line}: invalid amount "${value}"`);
  }
  return Math.round(Number(cleaned) * 100);
}

function round2(x) {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

function divide(paise, count) {
  return count > 0 ? round2(paise / 100 / count) : null;
}

export function makeReport({ adsCsv, leadsCsv }) {
  const campaigns = new Map();
  const get = (rawName) => {
    const key = campaignKey(rawName);
    let c = campaigns.get(key);
    if (!c) {
      c = { campaign: rawName.trim(), paise: 0, phones: new Map() };
      campaigns.set(key, c);
    }
    return c;
  };

  const ads = toRecords(adsCsv, ['Campaign name', 'Amount spent (INR)'], 'ads CSV');
  for (const row of ads) {
    // The totals row (and any other unnamed row) has no campaign name.
    if (!row['Campaign name']) continue;
    get(row['Campaign name']).paise += parsePaise(row['Amount spent (INR)'], row._line);
  }

  const leads = toRecords(leadsCsv, ['Phone', 'Campaign', 'Status'], 'leads CSV');
  for (const row of leads) {
    if (!row.Campaign) continue;
    const phone = phoneKey(row.Phone);
    if (!phone) continue;
    const c = get(row.Campaign);
    const qualified = row.Status.toLowerCase() === 'qualified';
    c.phones.set(phone, c.phones.get(phone) || qualified);
  }

  return [...campaigns.values()]
    .map(({ campaign, paise, phones }) => {
      const leadCount = phones.size;
      let qualified = 0;
      for (const q of phones.values()) if (q) qualified++;
      return {
        campaign,
        spend: paise / 100,
        leads: leadCount,
        qualified,
        costPerLead: divide(paise, leadCount),
        costPerQualified: divide(paise, qualified),
      };
    })
    .sort(
      (a, b) =>
        b.spend - a.spend ||
        b.leads - a.leads ||
        a.campaign.localeCompare(b.campaign),
    );
}
