import { Resend } from 'resend';
export async function sendWelcome({ to, name }) { const r = new Resend(process.env.RESEND_API_KEY); const { error } = await r.emails.send({ from: process.env.EMAIL_FROM, to, subject: 'Welcome', html: `<p>Hi ${name}</p>` }); if (error) throw new Error(error.message); }
