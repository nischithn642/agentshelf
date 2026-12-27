const post = (path, body) => fetch('https://api.stripe.com/v1/' + path, { method: 'POST', headers: { authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }, body: new URLSearchParams(body) }).then((r) => r.json());
export async function refundPayment({ paymentId }) { return (await post('refunds', { payment_intent: paymentId })).id; }
