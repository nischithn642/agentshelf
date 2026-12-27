import Stripe from 'stripe';

let cachedKey;
let cachedClient;

function getStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('Missing required environment variable: STRIPE_SECRET_KEY');
  }

  if (!cachedClient || cachedKey !== secretKey) {
    cachedClient = new Stripe(secretKey);
    cachedKey = secretKey;
  }

  return cachedClient;
}

function assertHttpUrl(value, name) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${name} must be a non-empty URL string`);
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new TypeError(`${name} must be a valid URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError(`${name} must use http or https protocol`);
  }

  return value;
}

export async function createCheckout({
  productName,
  amountCents,
  currency,
  successUrl,
  cancelUrl,
} = {}) {
  if (typeof productName !== 'string' || productName.trim().length === 0) {
    throw new TypeError('productName must be a non-empty string');
  }

  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new RangeError('amountCents must be a positive integer');
  }

  if (typeof currency !== 'string' || !/^[a-zA-Z]{3}$/.test(currency.trim())) {
    throw new TypeError('currency must be a 3-letter ISO currency code');
  }

  assertHttpUrl(successUrl, 'successUrl');
  assertHttpUrl(cancelUrl, 'cancelUrl');

  const stripe = getStripeClient();

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency.trim().toLowerCase(),
          unit_amount: amountCents,
          product_data: {
            name: productName.trim(),
          },
        },
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (typeof session.url !== 'string' || session.url.length === 0) {
    throw new Error('Stripe Checkout session did not return a hosted payment URL');
  }

  return session.url;
}
