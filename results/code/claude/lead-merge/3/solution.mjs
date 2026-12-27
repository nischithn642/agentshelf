// Returns an Indian mobile number as +91XXXXXXXXXX, or null if it isn't a valid one.
export function normalizePhone(value) {
  if (value === null || value === undefined) return null;
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 14 && digits.startsWith('0091')) digits = digits.slice(4);
  else if (digits.length === 13 && digits.startsWith('910')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export function normalizeEmail(value) {
  if (value === null || value === undefined) return null;
  const email = String(value).trim().toLowerCase();
  return email === '' ? null : email;
}

function normalizeText(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function toTime(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  const t = Date.parse(value);
  return Number.isNaN(t) ? Infinity : t;
}

export function mergeLeads(leads) {
  const n = leads.length;
  const rows = leads.map((lead, index) => ({
    lead,
    index,
    time: toTime(lead.createdAt),
    name: normalizeText(lead.name),
    phone: normalizePhone(lead.phone),
    email: normalizeEmail(lead.email),
    source: normalizeText(lead.source),
  }));

  // Union-find over lead indices.
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const byPhone = new Map();
  const byEmail = new Map();
  for (const row of rows) {
    for (const [key, map] of [[row.phone, byPhone], [row.email, byEmail]]) {
      if (key === null) continue;
      const seen = map.get(key);
      if (seen === undefined) map.set(key, row.index);
      else union(seen, row.index);
    }
  }

  // Earliest first; input order breaks ties.
  const sorted = [...rows].sort((a, b) => a.time - b.time || a.index - b.index);

  const groups = new Map();
  const result = [];
  for (const row of sorted) {
    const root = find(row.index);
    let group = groups.get(root);
    if (!group) {
      group = {
        ids: [],
        name: null,
        phone: null,
        email: null,
        sources: [],
        createdAt: row.lead.createdAt,
        seenSources: new Set(),
      };
      groups.set(root, group);
      result.push(group);
    }
    group.ids.push(row.lead.id);
    if (group.name === null) group.name = row.name;
    if (group.phone === null) group.phone = row.phone;
    if (group.email === null) group.email = row.email;
    if (row.source !== null && !group.seenSources.has(row.source)) {
      group.seenSources.add(row.source);
      group.sources.push(row.source);
    }
  }

  return result.map(({ ids, name, phone, email, sources, createdAt }) => ({
    ids, name, phone, email, sources, createdAt,
  }));
}
