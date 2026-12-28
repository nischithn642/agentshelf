import { setTimeout as delay } from 'node:timers/promises';

const ENDPOINT = 'https://api.hubapi.com/crm/v3/objects/contacts/batch/upsert';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const RESERVED_PROPERTIES = new Set(['email', 'firstname', 'lastname', 'phone']);

export class CRMError extends Error {
  constructor(message, { status, code, retryable = false } = {}) {
    super(message);
    this.name = 'CRMError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function requiredString(value, label, maximum) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a nonempty string`);
  }
  const result = value.trim();
  if (result.length > maximum || /[\u0000-\u001f\u007f]/u.test(result)) {
    throw new TypeError(`${label} is too long or contains control characters`);
  }
  return result;
}

function retryDelay(response, attempt) {
  const value = response?.headers.get('retry-after');
  if (value) {
    const milliseconds = /^\d+(?:\.\d+)?$/u.test(value)
      ? Number(value) * 1000
      : Date.parse(value) - Date.now();
    if (Number.isFinite(milliseconds)) return Math.max(0, milliseconds);
  }
  return 500 * 2 ** attempt + Math.floor(Math.random() * 250);
}

export async function saveLead({ name, email, phone, source } = {}) {
  const fullName = requiredString(name, 'name', 255);
  const normalizedEmail = requiredString(email, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalizedEmail)) {
    throw new TypeError('email must be a valid email address');
  }
  const normalizedPhone = requiredString(phone, 'phone', 100);
  const campaign = requiredString(source, 'source', 1000);
  const token = requiredString(process.env.HUBSPOT_ACCESS_TOKEN, 'HUBSPOT_ACCESS_TOKEN', 4096);
  const campaignProperty = requiredString(
    process.env.HUBSPOT_CAMPAIGN_PROPERTY,
    'HUBSPOT_CAMPAIGN_PROPERTY (an existing writable text contact property)',
    100,
  );
  if (!/^[a-z][a-z0-9_]*$/u.test(campaignProperty) || RESERVED_PROPERTIES.has(campaignProperty)) {
    throw new TypeError('HUBSPOT_CAMPAIGN_PROPERTY must name a separate campaign property');
  }

  const [firstName, ...remainingName] = fullName.split(/\s+/u);
  const body = JSON.stringify({
    inputs: [{
      id: normalizedEmail,
      idProperty: 'email',
      properties: {
        email: normalizedEmail,
        firstname: firstName,
        lastname: remainingName.join(' '),
        phone: normalizedPhone,
        [campaignProperty]: campaign,
      },
    }],
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response;
    let payload;
    try {
      response = await fetch(ENDPOINT, {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      const text = await response.text();
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    } catch {
      if (attempt < 2) {
        await delay(retryDelay(undefined, attempt));
        continue;
      }
      throw new CRMError('CRM request failed or timed out; the write may have succeeded. Retry with the same email.', {
        code: 'TRANSPORT_ERROR', retryable: true,
      });
    }

    if (!response.ok) {
      const retryable = RETRYABLE.has(response.status);
      const wait = retryDelay(response, attempt);
      if (retryable && attempt < 2 && wait <= 30_000) {
        await delay(wait);
        continue;
      }
      throw new CRMError(`CRM rejected the lead (HTTP ${response.status})`, {
        status: response.status, code: 'HTTP_ERROR', retryable,
      });
    }

    if (payload?.status !== 'COMPLETE' ||
        (payload.numErrors ?? 0) !== 0 ||
        (payload.errors?.length ?? 0) !== 0 ||
        !Array.isArray(payload.results) || payload.results.length !== 1) {
      throw new CRMError('CRM did not confirm a completed lead save', {
        status: response.status, code: 'UNCONFIRMED_WRITE',
      });
    }
    const id = payload.results[0]?.id;
    if (typeof id !== 'string' || !id.trim()) {
      throw new CRMError('CRM returned an invalid contact ID', {
        status: response.status, code: 'INVALID_RESPONSE',
      });
    }
    return id;
  }
}
