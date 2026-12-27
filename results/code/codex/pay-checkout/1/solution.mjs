import Stripe from 'stripe';

function validateUrl(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${name} must be an absolute HTTP(S) URL`);
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError(`${name} must be an absolute HTTP(S) URL`);
  }

  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new TypeError(`${name} must be an HTTP(S) URL without credentials`);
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
  if (typeof productName !== 'string' || !productName.trim()) {
    throw new TypeError('productName must be a non-empty string');
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new TypeError('amountCents must be a positive safe integer in currency minor units');
  }
  if (typeof currency !== 'string' || !/^[a-zA-Z]{3}$/.test(currency)) {
    throw new TypeError('currency must be a three-letter currency code');
  }
  validateUrl(successUrl, 'successUrl');
  validateUrl(cancelUrl, 'cancelUrl');

  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY environment variable is required');
  }

  const stripe = new Stripe(secretKey, {
    timeout: 20_000,
    maxNetworkRetries: 2,
  });

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    line_items: [{
      price_data: {
        currency: currency.toLowerCase(),
        unit_amount: amountCents,
        product_data: { name: productName.trim() },
      },
      quantity: 1,
    }],
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (typeof session.url !== 'string' || !session.url) {
    throw new Error('Stripe did not return a hosted checkout URL');
  }
  return session.url;
}
