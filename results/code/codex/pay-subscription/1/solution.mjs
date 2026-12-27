import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';

function requiredString(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return value.trim();
}

function redirectUrl(value, name) {
  const text = requiredString(value, name);
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new TypeError(`${name} must be an absolute HTTP or HTTPS URL`);
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new TypeError(`${name} must be an HTTP or HTTPS URL without credentials`);
  }
  return text;
}

export async function createSubscription({
  email,
  planName,
  monthlyCents,
  currency,
  trialDays,
  successUrl,
  cancelUrl,
} = {}) {
  email = requiredString(email, 'email');
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TypeError('email must be a valid email address');
  }
  planName = requiredString(planName, 'planName');
  if (planName.length > 250) {
    throw new RangeError('planName must be at most 250 characters');
  }
  if (!Number.isSafeInteger(monthlyCents) || monthlyCents <= 0) {
    throw new RangeError('monthlyCents must be a positive safe integer in currency minor units');
  }
  currency = requiredString(currency, 'currency').toLowerCase();
  if (!/^[a-z]{3}$/.test(currency)) {
    throw new TypeError('currency must be a three-letter currency code');
  }
  if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 730) {
    throw new RangeError('trialDays must be an integer between 1 and 730');
  }
  successUrl = redirectUrl(successUrl, 'successUrl');
  cancelUrl = redirectUrl(cancelUrl, 'cancelUrl');

  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is required');
  }
  const stripe = new Stripe(secretKey, {
    timeout: 20_000,
    maxNetworkRetries: 2,
  });

  const session = await stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer_email: email,
      payment_method_collection: 'always',
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            unit_amount: monthlyCents,
            recurring: { interval: 'month' },
            product_data: { name: planName },
          },
        },
      ],
      subscription_data: {
        trial_period_days: trialDays,
        trial_settings: { end_behavior: { missing_payment_method: 'cancel' } },
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: randomUUID() },
  );

  if (typeof session.url !== 'string' || !session.url.startsWith('https://')) {
    throw new Error('Stripe did not return a hosted Checkout URL');
  }
  return session.url;
}
