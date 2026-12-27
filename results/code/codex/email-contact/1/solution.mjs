function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new TypeError(`${label} must be non-empty text of at most ${maxLength} characters`);
  }
  return value.trim();
}

function mailbox(value, label) {
  const address = requiredText(value, label, 254);
  if (
    /[\s\x00-\x1f\x7f<>,;:"\\]/u.test(address) ||
    !/^[^@]+@[^@]+\.[^@]+$/u.test(address)
  ) {
    throw new TypeError(`${label} must be a single email address`);
  }
  return address;
}

export async function sendContact({ name, email, message }) {
  const visitorName = requiredText(name, 'name', 200);
  const visitorEmail = mailbox(email, 'email');
  const visitorMessage = requiredText(message, 'message', 20_000);
  const to = mailbox(process.env.CONTACT_TO, 'CONTACT_TO');
  const from = mailbox(process.env.CONTACT_FROM, 'CONTACT_FROM');
  const apiKey = requiredText(process.env.RESEND_API_KEY, 'RESEND_API_KEY', 1024);

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: visitorEmail,
      subject: 'New contact form submission',
      text: `Name: ${visitorName}\nEmail: ${visitorEmail}\n\n${visitorMessage}`,
    }),
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Contact email was not accepted (HTTP ${response.status})`);
  }

  const result = await response.json();
  if (typeof result?.id !== 'string' || !result.id) {
    throw new Error('Email provider returned an invalid response');
  }
  return { id: result.id };
}
