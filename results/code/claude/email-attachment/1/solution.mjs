import nodemailer from 'nodemailer';

let transporter;

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

function getTransporter() {
  if (transporter) return transporter;

  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  transporter = nodemailer.createTransport({
    host: requireEnv('SMTP_HOST'),
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    auth: user ? { user, pass } : undefined,
    pool: true,
  });
  return transporter;
}

function sanitizeFilename(filename) {
  // Strip path components and control characters / header-breaking chars.
  const base = String(filename).split(/[\\/]/).pop();
  const clean = base.replace(/[\x00-\x1f\x7f"]/g, '').trim();
  return clean || 'invoice.pdf';
}

export async function sendInvoice({ to, filename, pdf }) {
  if (typeof to !== 'string' || !to.trim() || /[\r\n]/.test(to)) {
    throw new TypeError('sendInvoice: "to" must be a valid email address');
  }
  if (typeof filename !== 'string' || !filename.trim()) {
    throw new TypeError('sendInvoice: "filename" must be a non-empty string');
  }
  if (!Buffer.isBuffer(pdf) || pdf.length === 0) {
    throw new TypeError('sendInvoice: "pdf" must be a non-empty Buffer');
  }

  const from = requireEnv('INVOICE_FROM');
  const safeName = sanitizeFilename(filename);

  const info = await getTransporter().sendMail({
    from,
    to: to.trim(),
    replyTo: process.env.INVOICE_REPLY_TO || undefined,
    subject: process.env.INVOICE_SUBJECT || 'Your invoice',
    text: `Hello,\n\nPlease find your invoice attached (${safeName}).\n\nThank you for your business.`,
    html: `<p>Hello,</p><p>Please find your invoice attached.</p><p>Thank you for your business.</p>`,
    attachments: [
      {
        filename: safeName,
        content: pdf,
        contentType: 'application/pdf',
      },
    ],
  });

  if (info.rejected?.length) {
    throw new Error(`Invoice email rejected for: ${info.rejected.join(', ')}`);
  }

  return { messageId: info.messageId };
}
