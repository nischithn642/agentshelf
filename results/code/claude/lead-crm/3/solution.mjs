// Saves website form leads as HubSpot contacts.
//
// Environment:
//   HUBSPOT_ACCESS_TOKEN     (required) Private app token with crm.objects.contacts.write scope
//   HUBSPOT_SOURCE_PROPERTY  (optional) Contact property that stores the ad campaign name.
//                            Defaults to "lead_campaign" (create it in HubSpot as a single-line text property).
//   HUBSPOT_BASE_URL         (optional) Defaults to https://api.hubapi.com
//   HUBSPOT_TIMEOUT_MS       (optional) Per-request timeout, defaults to 10000

const MAX_ATTEMPTS = 4;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class LeadValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LeadValidationError';
  }
}

export class CrmError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.name = 'CrmError';
    this.status = status;
    this.body = body;
  }
}

function getConfig() {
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
  if (value === undefined || value === null) return '';
  return String(value).trim().replace(/\s+/g, ' ');
}

function splitName(fullName) {
  const parts = fullName.split(' ').filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { firstname: parts[0] };
  return { firstname: parts.slice(0, -1).join(' '), lastname: parts.at(-1) };
}

function buildProperties({ name, email, phone, source }, sourceProperty) {
  const normalizedEmail = clean(email).toLowerCase();
  if (!EMAIL_RE.test(normalizedEmail)) {
    throw new LeadValidationError('A valid email is required');
  }

  // Only send fields that have values, so a resubmission with a blank field
  // does not wipe data the sales team already has.
  const properties = { email: normalizedEmail, ...splitName(clean(name)) };
  const cleanPhone = clean(phone);
  if (cleanPhone) properties.phone = cleanPhone;
  const cleanSource = clean(source);
  if (cleanSource) properties[sourceProperty] = cleanSource;
  return properties;
}

function isRetryable(status) {
  return status === 429 || status >= 500;
}

function retryDelayMs(attempt, response) {
  const retryAfter = Number(response?.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, 30_000);
  const base = 500 * 2 ** (attempt - 1);
  return base + Math.random() * base;
}

async function request(config, path, body) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let response;
    try {
      response = await fetch(`${config.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (err) {
      // Network failure or timeout: the upsert is idempotent, so retrying is safe.
      lastError = new CrmError(`HubSpot request failed: ${err.message}`);
      lastError.cause = err;
      if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, retryDelayMs(attempt)));
      continue;
    }

    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }

    if (response.ok) return data;

    lastError = new CrmError(
      `HubSpot responded with ${response.status}: ${data.message || text || response.statusText}`,
      { status: response.status, body: data },
    );
    if (!isRetryable(response.status) || attempt === MAX_ATTEMPTS) throw lastError;
    await new Promise((r) => setTimeout(r, retryDelayMs(attempt, response)));
  }
  throw lastError;
}

export async function saveLead({ name, email, phone, source } = {}) {
  const config = getConfig();
  const properties = buildProperties({ name, email, phone, source }, config.sourceProperty);

  // Upsert keyed on email: creates the contact if new, updates it otherwise,
  // in a single call with no race between lookup and create.
  const data = await request(config, '/crm/v3/objects/contacts/batch/upsert', {
    inputs: [{ id: properties.email, idProperty: 'email', properties }],
  });

  const id = data?.results?.[0]?.id;
  if (!id) {
    throw new CrmError('HubSpot upsert returned no contact ID', { body: data });
  }
  return String(id);
}
