import nodemailer from 'nodemailer';
export async function sendContact({ name, email, message }) {
  const url = process.env.SMTP_URL; if (!/^smtps?:\/\//.test(url ?? '')) throw new Error('SMTP_URL must start with smtp:// or smtps://');
  await nodemailer.createTransport(url).sendMail({ from: process.env.MAIL_FROM, to: process.env.CONTACT_TO, replyTo: { name, address: email }, subject: `Message from ${name}`, text: message });
}
