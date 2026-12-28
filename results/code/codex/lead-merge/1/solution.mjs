function nonEmptyText(value) {
  return typeof value === 'string' ? value.trim() || null : null;
}

function normalizePhone(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) {
    value = String(value);
  }
  if (typeof value !== 'string' || /[^\d\s+().-]/u.test(value)) {
    return null;
  }

  let digits = value.replace(/\D/g, '');
  if (digits.length === 14 && digits.startsWith('0091')) {
    digits = digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export function mergeLeads(leads) {
  if (!Array.isArray(leads)) {
    throw new TypeError('leads must be an array');
  }

  const records = leads.map((lead, index) => {
    if (lead === null || typeof lead !== 'object') {
      throw new TypeError(`Invalid lead at index ${index}`);
    }
    const time = lead.createdAt == null
      ? NaN
      : new Date(lead.createdAt).getTime();
    if (!Number.isFinite(time)) {
      throw new TypeError(`Invalid createdAt at index ${index}`);
    }
    return {
      lead,
      index,
      time,
      name: nonEmptyText(lead.name),
      phone: normalizePhone(lead.phone),
      email: nonEmptyText(lead.email)?.toLowerCase() ?? null,
    };
  });

  const parents = records.map((_, index) => index);
  const sizes = new Array(records.length).fill(1);

  function find(index) {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  }

  function union(left, right) {
    let a = find(left);
    let b = find(right);
    if (a === b) return;
    if (sizes[a] < sizes[b]) [a, b] = [b, a];
    parents[b] = a;
    sizes[a] += sizes[b];
  }

  const phoneOwners = new Map();
  const emailOwners = new Map();
  for (const { index, phone, email } of records) {
    if (phone !== null) {
      if (phoneOwners.has(phone)) union(index, phoneOwners.get(phone));
      else phoneOwners.set(phone, index);
    }
    if (email !== null) {
      if (emailOwners.has(email)) union(index, emailOwners.get(email));
      else emailOwners.set(email, index);
    }
  }

  records.sort((a, b) => a.time - b.time || a.index - b.index);

  const groups = new Map();
  for (const { lead, index, name, phone, email } of records) {
    const root = find(index);
    let group = groups.get(root);
    if (!group) {
      group = {
        result: {
          ids: [],
          name: null,
          phone: null,
          email: null,
          sources: [],
          createdAt: lead.createdAt,
        },
        seenSources: new Set(),
      };
      groups.set(root, group);
    }

    const { result, seenSources } = group;
    result.ids.push(lead.id);
    result.name ??= name;
    result.phone ??= phone;
    result.email ??= email;
    if (!seenSources.has(lead.source)) {
      seenSources.add(lead.source);
      result.sources.push(lead.source);
    }
  }

  return Array.from(groups.values(), ({ result }) => result);
}
