import Stripe from 'stripe';

function assertHttpUrl(value, fieldName) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty URL string`);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new TypeError(`${fieldName} must be a valid URL`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError(`${fieldName} must use http or https protocol`);
  }
  return value;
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
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('Missing required environment variable: STRIPE_SECRET_KEY');
  }

  if (typeof email !== 'string' || !email.trim().includes('@')) {
    throw new TypeError('email must be a valid email address');
  }
  if (typeof planName !== 'string' || planName.trim().length === 0) {
    throw new TypeError('planName must be a non-empty string');
  }
  if (!Number.isInteger(monthlyCents) || monthlyCents <= 0) {
    throw new TypeError('monthlyCents must be a positive integer');
  }
  if (typeof currency !== 'string' || !/^[a-zA-Z]{3}$/.test(currency)) {
    throw new TypeError('currency must be a 3-letter ISO currency code');
  }
  if (trialDays !== undefined && trialDays !== null) {
    if (!Number.isInteger(trialDays) || trialDays < 0) {
      throw new TypeError('trialDays must be a non-negative integer');
    }
  }

  const validSuccessUrl = assertHttpUrl(successUrl, 'successUrl');
  const validCancelUrl = assertHttpUrl(cancelUrl, 'cancelUrl');

  const stripe = new Stripe(secretKey);

  const sessionParams = {
    mode: 'subscription',
    customer_email: email.trim(),
    success_url: validSuccessUrl,
    cancel_url: validCancelUrl,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: monthlyCents,
          recurring: { interval: 'month' },
          product_data: { name: planName.trim() },
        },
      },
    ],
  };

  if (trialDays > 0) {
    sessionParams.subscription_data = {
      trial_period_days: trialDays,
    };
  }

  const session = await stripe.checkout.sessions.create(sessionParams);

  if (typeof session?.url !== 'string' || session.url.length === 0) {
    throw new Error('Stripe Checkout session did not return a hosted payment URL');
  }

  return session.url;
}
