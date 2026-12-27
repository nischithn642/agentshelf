import { Resend } from 'resend';

const MAX_NAME_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 10_000;
const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function stripHeaderControls(value) {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getRequiredEnv(key) {
  const value = process.env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function validateInput({ name, email, message }) {
  if (typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string') {
    throw new TypeError('name, email, and message must be strings');
  }

  const cleanName = stripHeaderControls(name);
  const cleanEmail = stripHeaderControls(email);
  const cleanMessage = message.trim();

  if (!cleanName) {
    throw new Error('Name is required');
  }
  if (cleanName.length > MAX_NAME_LENGTH) {
    throw new Error(`Name must be at most ${MAX_NAME_LENGTH} characters`);
  }

  if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
    throw new Error('A valid email address is required');
  }
  if (cleanEmail.length > MAX_EMAIL_LENGTH) {
    throw new Error(`Email must be at most ${MAX_EMAIL_LENGTH} characters`);
  }

  if (!cleanMessage) {
    throw new Error('Message is required');
  }
  if (cleanMessage.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`Message must be at most ${MAX_MESSAGE_LENGTH} characters`);
  }

  return { name: cleanName, email: cleanEmail, message: cleanMessage };
}

export async function sendContact(input = {}) {
  const { name, email, message } = validateInput(input);

  const apiKey = getRequiredEnv('RESEND_API_KEY');
  const to = getRequiredEnv('CONTACT_TO');
  const from = getRequiredEnv('CONTACT_FROM');

  const resend = new Resend(apiKey);

  const text = [
    `Name: ${name}`,
    `Email: ${email}`,
    '',
    message,
  ].join('\n');

  const html = [
    `<p><strong>Name:</strong> ${escapeHtml(name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(email)}</p>`,
    '<hr>',
    `<p>${escapeHtml(message).replaceAll('\n', '<br>')}</p>`,
  ].join('\n');

  const { data, error } = await resend.emails.send({
    from,
    to: [to],
    replyTo: email,
    subject: `New contact message from ${name}`,
    text,
    html,
  });

  if (error) {
    throw new Error(`Failed to send contact email: ${error.message}`, { cause: error });
  }

  return data;
}
