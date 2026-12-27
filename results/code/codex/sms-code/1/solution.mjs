import { Buffer } from 'node:buffer';

const E164 = /^\+[1-9][0-9]{1,14}$/;

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

export async function sendLoginCode({ phone, code } = {}) {
  if (typeof phone !== 'string' || !E164.test(phone)) {
    throw new TypeError('phone must be a phone number in E.164 format.');
  }
  if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) {
    throw new TypeError('code must be a string containing exactly six digits.');
  }

  const accountSid = requiredEnv('TWILIO_ACCOUNT_SID');
  const authToken = requiredEnv('TWILIO_AUTH_TOKEN');
  if (!/^AC[0-9a-fA-F]{32}$/.test(accountSid)) {
    throw new Error('Invalid TWILIO_ACCOUNT_SID.');
  }

  const body = new URLSearchParams({
    To: phone,
    Body: `Your login code is ${code}. Do not share this code with anyone.`,
  });
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim();
  if (messagingServiceSid) {
    if (!/^MG[0-9a-fA-F]{32}$/.test(messagingServiceSid)) {
      throw new Error('Invalid TWILIO_MESSAGING_SERVICE_SID.');
    }
    body.set('MessagingServiceSid', messagingServiceSid);
  } else {
    const from = requiredEnv('TWILIO_FROM_NUMBER');
    if (!E164.test(from)) throw new Error('Invalid TWILIO_FROM_NUMBER.');
    body.set('From', from);
  }

  let response;
  let result;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
      },
    );
    result = await response.json();
  } catch {
    // A timeout can occur after acceptance; retrying could send duplicate codes.
    // Do not expose transport errors or provider bodies containing sensitive data.
    throw new Error('SMS request could not be completed; delivery status is unknown.');
  }

  if (!response.ok) {
    const error = new Error(`SMS provider rejected the request (HTTP ${response.status}).`);
    error.status = response.status;
    if (Number.isInteger(result?.code)) error.providerCode = result.code;
    throw error;
  }
  if (
    typeof result?.sid !== 'string' ||
    !/^SM[0-9a-fA-F]{32}$/.test(result.sid) ||
    typeof result.status !== 'string'
  ) {
    throw new Error('SMS provider returned an unexpected response; delivery status is unknown.');
  }
  if (['failed', 'undelivered', 'canceled'].includes(result.status)) {
    throw new Error('SMS provider could not send the login code.');
  }

  // Acceptance by the provider does not establish delivery to the handset.
  return { messageId: result.sid, status: result.status };
}
