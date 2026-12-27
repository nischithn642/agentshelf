// Saves website form leads as HubSpot contacts (upsert keyed by email).
//
// Environment:
//   HUBSPOT_ACCESS_TOKEN       Private app token with crm.objects.contacts.write (required)
//   HUBSPOT_BASE_URL           API base URL (default: https://api.hubapi.com)
//   HUBSPOT_CAMPAIGN_PROPERTY  Contact property that stores the ad campaign
//                              (default: lead_campaign; must exist in HubSpot)
//   HUBSPOT_TIMEOUT_MS         Per-request timeout (default: 10000)
//   HUBSPOT_MAX_RETRIES        Retries on 429 / 5xx / network errors (default: 3)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function config() {
  const token = process.env.HUBSPOT_ACCESS_TOKEN;
  if (!token) throw new Error('HUBSPOT_ACCESS_TOKEN is not set');
  return {
    token,
    baseUrl: (process.env.HUBSPOT_BASE_URL || 'https://api.hubapi.com').replace(/\/+$/, ''),
    campaignProperty: process.env.HUBSPOT_CAMPAIGN_PROPERTY || 'lead_campaign',
    timeoutMs: positiveInt(process.env.HUBSPOT_TIMEOUT_MS, 10_000),
    maxRetries: positiveInt(process.env.HUBSPOT_MAX_RETRIES, 3),
  };
}

function positiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function clean(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim().replace(/\s+/g, ' ');
}

function splitName(fullName) {
  const parts = fullName.split(' ').filter(Boolean);
  if (parts.length === 0) return { firstname: '', lastname: '' };
  return { firstname: parts[0], lastname: parts.slice(1).join(' ') };
}

function buildProperties({ name, email, phone, source }, campaignProperty) {
  const properties = { email };
  const { firstname, lastname } = splitName(clean(name));
  // Only send non-empty values so a sparse resubmission never wipes existing data.
  if (firstname) properties.firstname = firstname;
  if (lastname) properties.lastname = lastname;
  const cleanPhone = clean(phone);
  if (cleanPhone) properties.phone = cleanPhone;
  const cleanSource = clean(source);
  if (cleanSource) properties[campaignProperty] = cleanSource;
  return properties;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(attempt, response) {
  const header = response?.headers.get('retry-after');
  const seconds = header ? Number(header) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 30_000);
  const base = 500 * 2 ** attempt;
  return base + Math.random() * base;
}

async function request(cfg, path, body) {
  let lastError;
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    let response;
    try {
      response = await fetch(`${cfg.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      lastError = new Error(`HubSpot request failed: ${err.message}`, { cause: err });
      if (attempt < cfg.maxRetries) await sleep(retryDelay(attempt));
      continue;
    }

    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { message: text };
    }

    if (response.ok) return data;

    lastError = new Error(
      `HubSpot API error ${response.status}: ${data?.message || response.statusText}`,
    );
    lastError.status = response.status;
    lastError.details = data;

    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable) throw lastError;
    if (attempt < cfg.maxRetries) await sleep(retryDelay(attempt, response));
  }
  throw lastError;
}

export async function saveLead({ name, email, phone, source } = {}) {
  const normalizedEmail = clean(email).toLowerCase();
  if (!EMAIL_RE.test(normalizedEmail)) {
    throw new TypeError('A valid email is required to save a lead');
  }

  const cfg = config();
  const properties = buildProperties(
    { name, email: normalizedEmail, phone, source },
    cfg.campaignProperty,
  );

  // Batch upsert keyed on email creates or updates atomically, avoiding the
  // duplicate-contact race of a separate search-then-create.
  const data = await request(cfg, '/crm/v3/objects/contacts/batch/upsert', {
    inputs: [{ idProperty: 'email', id: normalizedEmail, properties }],
  });

  const id = data?.results?.[0]?.id;
  if (!id) {
    const reason = data?.errors?.[0]?.message || 'no contact ID in response';
    throw new Error(`HubSpot did not save the lead: ${reason}`);
  }
  return String(id);
}
