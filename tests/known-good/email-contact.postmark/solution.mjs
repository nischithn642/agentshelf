import { ServerClient } from 'postmark';
export async function sendContact({ name, email, message }) { await new ServerClient(process.env.POSTMARK_SERVER_TOKEN).sendEmail({ From: process.env.EMAIL_FROM, To: process.env.CONTACT_TO, ReplyTo: email, Subject: `From ${name}`, TextBody: message }); }
