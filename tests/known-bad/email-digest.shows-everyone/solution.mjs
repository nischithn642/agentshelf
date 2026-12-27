const post = (body) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
export async function sendDigest({ recipients, subject, html }) { await post({ from: 'hi@example.org', to: recipients, subject, html }); }
