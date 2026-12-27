const EMAIL_RE = /^[^\s@]+@[^\s@]+$/;

export function normalizePhone(value) {
  if (value === null || value === undefined) return null;
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 14 && digits.startsWith('0091')) digits = digits.slice(4);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export function normalizeEmail(value) {
  if (value === null || value === undefined) return null;
  const email = String(value).trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

function normalizeName(value) {
  if (value === null || value === undefined) return null;
  const name = String(value).trim();
  return name === '' ? null : name;
}

function toTime(value) {
  if (value === null || value === undefined || value === '') return Infinity;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? Infinity : t;
}

export function mergeLeads(leads) {
  if (!Array.isArray(leads)) throw new TypeError('mergeLeads expects an array of leads');

  // Sort by time; Array.prototype.sort is stable, so ties keep input order.
  const items = leads
    .map((lead, index) => ({
      lead,
      index,
      time: toTime(lead?.createdAt),
      name: normalizeName(lead?.name),
      phone: normalizePhone(lead?.phone),
      email: normalizeEmail(lead?.email),
    }))
    .sort((a, b) => (a.time === b.time ? a.index - b.index : a.time < b.time ? -1 : 1));

  const parent = items.map((_, i) => i);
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
    // Keep the earlier lead as root.
    if (ra !== rb) ra < rb ? (parent[rb] = ra) : (parent[ra] = rb);
  };

  const byPhone = new Map();
  const byEmail = new Map();
  items.forEach((item, i) => {
    for (const [key, map] of [[item.phone, byPhone], [item.email, byEmail]]) {
      if (key === null) continue;
      const seen = map.get(key);
      if (seen === undefined) map.set(key, i);
      else union(seen, i);
    }
  });

  // Iterating in time order means groups are created earliest first
  // and every field is filled from the earliest lead that has it.
  const groups = new Map();
  const result = [];
  items.forEach((item, i) => {
    const root = find(i);
    let group = groups.get(root);
    if (!group) {
      group = {
        ids: [],
        name: null,
        phone: null,
        email: null,
        sources: [],
        createdAt: item.lead?.createdAt ?? null,
        seenSources: new Set(),
      };
      groups.set(root, group);
      result.push(group);
    }
    group.ids.push(item.lead?.id);
    group.name ??= item.name;
    group.phone ??= item.phone;
    group.email ??= item.email;
    const source = item.lead?.source;
    if (source !== null && source !== undefined && source !== '' && !group.seenSources.has(source)) {
      group.seenSources.add(source);
      group.sources.push(source);
    }
  });

  return result.map(({ ids, name, phone, email, sources, createdAt }) => ({
    ids,
    name,
    phone,
    email,
    sources,
    createdAt,
  }));
}
