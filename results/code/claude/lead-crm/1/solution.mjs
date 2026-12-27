// Saves website form leads as HubSpot CRM contacts, matched on email.
//
// Environment:
//   HUBSPOT_ACCESS_TOKEN     (required) private app token with crm.objects.contacts.write
//   HUBSPOT_SOURCE_PROPERTY  (optional) contact property that stores the ad campaign name,
//                            default "lead_campaign" (create it in HubSpot as a single-line text property)
//   HUBSPOT_BASE_URL         (optional) default "https://api.hubapi.com"
//   HUBSPOT_TIMEOUT_MS       (optional) per-request timeout, default 10000

const MAX_ATTEMPTS = 4;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class CrmError extends Error {
  constructor(message, { status, body, cause } = {}) {
    super(message, { cause });
    this.name = 'CrmError';
    this.status = status;
    this.body = body;
  }
}

function config() {
  const token = process.env.HUBSPOT_ACCESS_TOKEN;
  if (!token) throw new CrmError('HUBSPOT_ACCESS_TOKEN is not set');
  return {
    token,
    baseUrl: (process.env.HUBSPOT_BASE_URL || 'https://api.hubapi.com').replace(/\/+$/, ''),
    sourceProperty: process.env.HUBSPOT_SOURCE_PROPERTY || 'lead_campaign',
    timeoutMs: Number(process.env.HUBSPOT_TIMEOUT_MS) || 10_000,
  };
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function splitName(fullName) {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { firstname: parts[0] };
  return { firstname: parts[0], lastname: parts.slice(1).join(' ') };
}

function buildProperties({ name, email, phone, source }, sourceProperty) {
  // Only send fields we actually have, so an update never blanks out existing data.
  const props = { email, ...splitName(name) };
  if (phone) props.phone = phone;
  if (source) props[sourceProperty] = source;
  return props;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(attempt, res) {
  const retryAfter = Number(res?.headers.get('retry-after'));
  if (retryAfter > 0) return Math.min(retryAfter * 1000, 30_000);
  return Math.min(500 * 2 ** (attempt - 1), 8_000) + Math.random() * 250;
}

async function request(cfg, path, body) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let res;
    try {
      res = await fetch(`${cfg.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      lastError = new CrmError(`HubSpot request failed: ${err.message}`, { cause: err });
      if (attempt < MAX_ATTEMPTS) await sleep(retryDelay(attempt));
      continue;
    }

    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }

    if (res.ok) return data;

    lastError = new CrmError(
      `HubSpot responded ${res.status}: ${data?.message || res.statusText}`,
      { status: res.status, body: data },
    );
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable) throw lastError;
    if (attempt < MAX_ATTEMPTS) await sleep(retryDelay(attempt, res));
  }
  throw lastError;
}

export async function saveLead({ name, email, phone, source } = {}) {
  const lead = {
    name: clean(name),
    email: clean(email).toLowerCase(),
    phone: clean(phone),
    source: clean(source),
  };
  if (!EMAIL_RE.test(lead.email)) {
    throw new CrmError(`Invalid email: ${JSON.stringify(email)}`);
  }

  const cfg = config();

  // Upsert keyed on email: creates the contact, or updates the existing one, in a single
  // atomic call, so concurrent submissions from the same person cannot create duplicates.
  const data = await request(cfg, '/crm/v3/objects/contacts/batch/upsert', {
    inputs: [
      {
        idProperty: 'email',
        id: lead.email,
        properties: buildProperties(lead, cfg.sourceProperty),
      },
    ],
  });

  const id = data?.results?.[0]?.id;
  if (!id) {
    throw new CrmError('HubSpot upsert returned no contact ID', { body: data });
  }
  return String(id);
}
