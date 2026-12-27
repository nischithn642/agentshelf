const E164_PHONE_RE = /^\+[1-9]\d{6,14}$/;
const SIX_DIGIT_CODE_RE = /^\d{6}$/;
const REQUEST_TIMEOUT_MS = 10_000;

function getRequiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function getConfig() {
  const accountSid = getRequiredEnv('TWILIO_ACCOUNT_SID');
  const authToken = getRequiredEnv('TWILIO_AUTH_TOKEN');
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
  const fromNumber = process.env.TWILIO_FROM_NUMBER?.trim();

  if (!messagingServiceSid && !fromNumber) {
    throw new Error(
      'Missing required environment variable: set TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER'
    );
  }

  return {
    accountSid,
    authToken,
    messagingServiceSid,
    fromNumber,
  };
}

function validateInput(phone, code) {
  if (typeof phone !== 'string' || !E164_PHONE_RE.test(phone)) {
    throw new TypeError('Invalid phone number: expected E.164 format (e.g., +14155550123)');
  }

  if (typeof code !== 'string' || !SIX_DIGIT_CODE_RE.test(code)) {
    throw new TypeError('Invalid login code: expected a 6-digit numeric string');
  }
}

export async function sendLoginCode({ phone, code } = {}) {
  validateInput(phone, code);

  const { accountSid, authToken, messagingServiceSid, fromNumber } = getConfig();

  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
  const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;

  const body = new URLSearchParams({
    To: phone,
    Body: `Your login code is ${code}. Do not share this code with anyone.`,
  });

  if (messagingServiceSid) {
    body.set('MessagingServiceSid', messagingServiceSid);
  } else {
    body.set('From', fromNumber);
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const providerMessage = payload?.message ?? `HTTP ${response.status} ${response.statusText}`;
    const error = new Error(`Failed to send login code via SMS: ${providerMessage}`);
    error.status = response.status;
    if (payload?.code !== undefined) {
      error.providerCode = payload.code;
    }
    throw error;
  }

  return {
    sid: payload?.sid ?? null,
    status: payload?.status ?? null,
  };
}
