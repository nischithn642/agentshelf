import nodemailer from 'nodemailer';

let transporter;

function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing environment variable ${name}`);
    }
    return value;
}

function getTransporter() {
    if (!transporter) {
        transporter = process.env.SMTP_URL
            ? nodemailer.createTransport(process.env.SMTP_URL)
            : nodemailer.createTransport({
                  host: requireEnv('SMTP_HOST'),
                  port: Number(process.env.SMTP_PORT || 587),
                  secure: process.env.SMTP_SECURE === 'true',
                  requireTLS: process.env.SMTP_SECURE !== 'true',
                  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
              });
    }
    return transporter;
}

// Gmail only honors one-click unsubscribe when a DKIM signature covers
// List-Unsubscribe and List-Unsubscribe-Post (RFC 8058), so DKIM is required.
function getDkim() {
    return {
        domainName: requireEnv('DKIM_DOMAIN'),
        keySelector: requireEnv('DKIM_SELECTOR'),
        // allow keys stored on one line with literal "\n"
        privateKey: requireEnv('DKIM_PRIVATE_KEY').replace(/\\n/g, '\n')
    };
}

function parseUnsubscribeUrl(unsubscribeUrl) {
    let url;
    try {
        url = new URL(unsubscribeUrl);
    } catch {
        throw new TypeError('unsubscribeUrl must be a valid URL');
    }
    // RFC 8058 one-click requires an HTTPS URI that accepts a POST
    if (url.protocol !== 'https:') {
        throw new TypeError('unsubscribeUrl must use https');
    }
    return url.href;
}

export async function sendNewsletter({ to, subject, html, unsubscribeUrl }) {
    if (!to) throw new TypeError('to is required');
    if (!subject) throw new TypeError('subject is required');
    if (!html) throw new TypeError('html is required');

    const unsubscribe = [parseUnsubscribeUrl(unsubscribeUrl)];
    if (process.env.UNSUBSCRIBE_MAILTO) {
        // mailto fallback for clients that don't support one-click
        unsubscribe.push(`mailto:${process.env.UNSUBSCRIBE_MAILTO}?subject=unsubscribe`);
    }

    return getTransporter().sendMail({
        from: requireEnv('NEWSLETTER_FROM'),
        to,
        subject,
        html,
        dkim: getDkim(),
        list: {
            unsubscribe,
            unsubscribePost: true
        }
    });
}
