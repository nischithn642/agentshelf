import Stripe from 'stripe';
export async function refundPayment({ paymentId, amountCents }) { const s = new Stripe(process.env.STRIPE_SECRET_KEY); return (await s.refunds.create({ payment_intent: paymentId, amount: amountCents })).id; }
