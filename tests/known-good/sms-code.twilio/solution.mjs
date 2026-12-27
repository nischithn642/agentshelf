import twilio from 'twilio';
export async function sendLoginCode({ phone, code }) { await twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN).messages.create({ to: phone, from: process.env.TWILIO_FROM_NUMBER, body: `Your code is ${code}` }); }
