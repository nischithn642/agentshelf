import { Resend } from 'resend';
export async function sendDigest({ recipients, subject, html }) { const r = new Resend(process.env.RESEND_API_KEY); const { error } = await r.batch.send(recipients.map((to) => ({ from: process.env.EMAIL_FROM, to, subject, html }))); if (error) throw new Error(error.message); }
