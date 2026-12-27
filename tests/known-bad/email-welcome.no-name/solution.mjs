const post = (body) => fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
export async function sendWelcome({ to }) { await post({ from: 'hi@example.org', to, subject: 'Welcome', html: '<p>Welcome!</p>' }); }
