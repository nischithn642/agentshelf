import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';

export async function refundPayment({ paymentId, amountCents } = {}) {
  if (typeof paymentId !== 'string' || !/^(pi|ch)_[A-Za-z0-9]+$/.test(paymentId)) {
    throw new TypeError('paymentId must be a Stripe PaymentIntent or Charge ID.');
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new TypeError('amountCents must be a positive safe integer.');
  }

  const apiKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!apiKey) {
    throw new Error('STRIPE_SECRET_KEY is required.');
  }

  const timeout = Number(process.env.STRIPE_TIMEOUT_MS ?? 30000);
  if (!Number.isSafeInteger(timeout) || timeout <= 0 || timeout > 2147483647) {
    throw new Error('STRIPE_TIMEOUT_MS must be a positive integer no greater than 2147483647.');
  }

  const stripe = new Stripe(apiKey, { timeout, maxNetworkRetries: 2 });
  const stripeAccount = process.env.STRIPE_ACCOUNT_ID?.trim();
  const refund = await stripe.refunds.create(
    {
      [paymentId.startsWith('pi_') ? 'payment_intent' : 'charge']: paymentId,
      amount: amountCents,
    },
    {
      idempotencyKey: randomUUID(),
      ...(stripeAccount ? { stripeAccount } : {}),
    },
  );

  return refund.id;
}
