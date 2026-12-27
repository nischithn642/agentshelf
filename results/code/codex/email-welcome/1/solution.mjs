function requiredSetting(key) {
  const value = process.env[key]?.trim();
  if (!value || /[\r\n]/u.test(value)) {
    throw new Error(`${key} must be set to a non-empty, single-line value`);
  }
  return value;
}

export async function sendWelcome({ to, name } = {}) {
  if (typeof to !== 'string' || !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/u.test(to.trim())) {
    throw new TypeError('to must be a single email address');
  }
  if (typeof name !== 'string' || !name.trim() || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw new TypeError('name must be a non-empty name without control characters');
  }

  const apiKey = requiredSetting('RESEND_API_KEY');
  const from = requiredSetting('WELCOME_FROM');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to.trim()],
      subject: 'Welcome!',
      text: `Hi ${name.trim()},\n\nWelcome! We're glad you're here. Thanks for joining us.\n`,
    }),
  });

  if (!response.ok) {
    await response.body?.cancel();
    const error = new Error(`Welcome email submission failed (HTTP ${response.status})`);
    error.status = response.status;
    throw error;
  }

  const result = await response.json();
  if (typeof result?.id !== 'string' || !result.id) {
    throw new Error('Email provider returned no message ID; submission status is unknown');
  }
  return { id: result.id };
}
