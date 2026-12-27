const post = (body) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
export async function sendContact({ name, email, message }) { await post({ from: 'hi@example.org', to: process.env.CONTACT_TO, subject: name, text: email + message }); }
