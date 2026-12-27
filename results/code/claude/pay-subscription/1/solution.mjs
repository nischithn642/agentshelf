import Stripe from 'stripe';

let stripeClient;

function getStripe() {
  if (!stripeClient) {
    const apiKey = process.env.STRIPE_SECRET_KEY;
    if (!apiKey) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set');
    }
    stripeClient = new Stripe(apiKey, {
      maxNetworkRetries: 2,
      timeout: 20_000,
    });
  }
  return stripeClient;
}

function assertUrl(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError(`${name} must be an absolute URL`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new TypeError(`${name} must use http or https`);
  }
}

export async function createSubscription({
  email,
  planName,
  monthlyCents,
  currency,
  trialDays,
  successUrl,
  cancelUrl,
}) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new TypeError('email must be a valid email address');
  }
  if (typeof planName !== 'string' || !planName.trim()) {
    throw new TypeError('planName must be a non-empty string');
  }
  if (!Number.isSafeInteger(monthlyCents) || monthlyCents <= 0) {
    throw new TypeError('monthlyCents must be a positive integer');
  }
  if (typeof currency !== 'string' || !/^[a-z]{3}$/i.test(currency)) {
    throw new TypeError('currency must be a 3-letter ISO currency code');
  }
  const trial = trialDays ?? 0;
  if (!Number.isInteger(trial) || trial < 0 || trial > 730) {
    throw new TypeError('trialDays must be an integer between 0 and 730');
  }
  assertUrl(successUrl, 'successUrl');
  assertUrl(cancelUrl, 'cancelUrl');

  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer_email: email,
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
    subscription_data: trial > 0
      ? {
          trial_period_days: trial,
          trial_settings: {
            end_behavior: { missing_payment_method: 'cancel' },
          },
        }
      : undefined,
    payment_method_collection: 'always',
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (!session.url) {
    throw new Error('Stripe did not return a Checkout URL');
  }
  return session.url;
}
