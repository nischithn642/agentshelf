// Merge leads from several sources into one entry per person.
// Leads are the same person when they share a normalized phone or email,
// directly or through a chain of other leads (union-find over shared keys).

export function normalizePhone(value) {
  if (value === null || value === undefined) return null;
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 14 && digits.startsWith('0091')) digits = digits.slice(4);
  else if (digits.length === 13 && digits.startsWith('091')) digits = digits.slice(3);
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
  if (typeof value === 'string') return Date.parse(value);
  return NaN;
}

export function mergeLeads(leads) {
  const items = (leads ?? []).map((lead, index) => {
    const time = toTime(lead?.createdAt);
    return {
      lead,
      index,
      // Leads with unparseable dates sort after all dated ones.
      time: Number.isNaN(time) ? Infinity : time,
      name: normalizeText(lead?.name),
      phone: normalizePhone(lead?.phone),
      email: normalizeEmail(lead?.email),
      source: normalizeText(lead?.source),
    };
  });

  items.sort((a, b) => a.time - b.time || a.index - b.index);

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
    // Keep the earliest item as root so groups stay ordered by time.
    if (ra !== rb) {
      if (ra < rb) parent[rb] = ra;
      else parent[ra] = rb;
    }
  };

  const firstByKey = new Map();
  items.forEach((item, i) => {
    for (const key of [item.phone && `p:${item.phone}`, item.email && `e:${item.email}`]) {
      if (!key) continue;
      const seen = firstByKey.get(key);
      if (seen === undefined) firstByKey.set(key, i);
      else union(seen, i);
    }
  });

  const groups = new Map();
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
    }
    group.ids.push(item.lead?.id);
    group.name ??= item.name;
    group.phone ??= item.phone;
    group.email ??= item.email;
    if (item.source !== null && !group.seenSources.has(item.source)) {
      group.seenSources.add(item.source);
      group.sources.push(item.source);
    }
  });

  // Roots are the earliest item of each group, so iterating in root order
  // gives people earliest first.
  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, { seenSources, ...person }]) => person);
}
