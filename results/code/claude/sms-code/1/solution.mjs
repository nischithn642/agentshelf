// Sends login codes by SMS through Twilio's Programmable Messaging REST API.
//
// Environment:
//   TWILIO_ACCOUNT_SID            required
//   TWILIO_AUTH_TOKEN             required
//   TWILIO_MESSAGING_SERVICE_SID  one of these two is required (service SID preferred)
//   TWILIO_FROM_NUMBER            E.164 sender number
//   SMS_APP_NAME                  optional, shown in the message (default "Your")
//   SMS_WEBOTP_DOMAIN             optional, adds a WebOTP line ("@example.com #123456")
//   TWILIO_API_BASE_URL           optional, override for testing/proxies
//   SMS_TIMEOUT_MS                optional, request timeout (default 10000)

const E164 = /^\+[1-9]\d{7,14}$/;
const SIX_DIGITS = /^\d{6}$/;

export class SmsError extends Error {
  constructor(message, { status, code, retryable = false, cause } = {}) {
    super(message, { cause });
    this.name = 'SmsError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function loadConfig(env = process.env) {
  const accountSid = env.TWILIO_ACCOUNT_SID;
  const authToken = env.TWILIO_AUTH_TOKEN;
  const messagingServiceSid = env.TWILIO_MESSAGING_SERVICE_SID;
  const fromNumber = env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken) {
    throw new SmsError('TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set');
  }
  if (!messagingServiceSid && !fromNumber) {
    throw new SmsError('Set TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER');
  }

  const timeoutMs = Number.parseInt(env.SMS_TIMEOUT_MS ?? '', 10);

  return {
    accountSid,
    authToken,
    messagingServiceSid,
    fromNumber,
    appName: env.SMS_APP_NAME?.trim() || 'Your',
    webOtpDomain: env.SMS_WEBOTP_DOMAIN?.trim() || null,
    baseUrl: (env.TWILIO_API_BASE_URL || 'https://api.twilio.com').replace(/\/+$/, ''),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10_000,
  };
}

function buildBody(code, { appName, webOtpDomain }) {
  const label = appName === 'Your' ? 'Your login code' : `Your ${appName} login code`;
  let text = `${label} is ${code}. It expires soon. Don't share it with anyone.`;
  if (webOtpDomain) text += `\n\n@${webOtpDomain} #${code}`;
  return text;
}

function maskPhone(phone) {
  return phone.length > 4 ? `${'*'.repeat(phone.length - 4)}${phone.slice(-4)}` : '****';
}

export async function sendLoginCode({ phone, code } = {}) {
  if (typeof phone !== 'string' || !E164.test(phone)) {
    throw new SmsError('phone must be an E.164 number like +14155550123', { code: 'INVALID_PHONE' });
  }
  const codeStr = typeof code === 'number' ? String(code).padStart(6, '0') : code;
  if (typeof codeStr !== 'string' || !SIX_DIGITS.test(codeStr)) {
    throw new SmsError('code must be exactly 6 digits', { code: 'INVALID_CODE' });
  }

  const config = loadConfig();

  const form = new URLSearchParams({ To: phone, Body: buildBody(codeStr, config) });
  if (config.messagingServiceSid) form.set('MessagingServiceSid', config.messagingServiceSid);
  else form.set('From', config.fromNumber);

  const url = `${config.baseUrl}/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;
  const auth = Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64');

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (err) {
    throw new SmsError(`Failed to reach SMS provider for ${maskPhone(phone)}`, {
      code: err?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK',
      retryable: true,
      cause: err,
    });
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response; handled below.
  }

  if (!res.ok) {
    // Never include the code or full number in errors; they may end up in logs.
    const providerCode = data?.code;
    throw new SmsError(
      `SMS provider rejected message to ${maskPhone(phone)}: ${res.status}${data?.message ? ` ${data.message}` : ''}`
        .replaceAll(codeStr, '******')
        .replaceAll(phone, maskPhone(phone)),
      {
        status: res.status,
        code: providerCode ?? 'PROVIDER_ERROR',
        retryable: res.status === 429 || res.status >= 500,
      },
    );
  }

  return { id: data?.sid ?? null, status: data?.status ?? null };
}
