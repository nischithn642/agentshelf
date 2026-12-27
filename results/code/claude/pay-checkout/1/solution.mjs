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

function assertHttpUrl(value, name) {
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

/**
 * Creates a Stripe Checkout Session for a one-time payment and returns the
 * hosted payment page URL. `amountCents` is in the currency's smallest unit
 * (e.g. cents for USD, yen for JPY), matching Stripe's `unit_amount`.
 */
export async function createCheckout({ productName, amountCents, currency, successUrl, cancelUrl } = {}) {
  if (typeof productName !== 'string' || productName.trim() === '') {
    throw new TypeError('productName must be a non-empty string');
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new TypeError('amountCents must be a positive integer');
  }
  if (typeof currency !== 'string' || !/^[a-z]{3}$/i.test(currency)) {
    throw new TypeError('currency must be a 3-letter ISO 4217 code');
  }
  assertHttpUrl(successUrl, 'successUrl');
  assertHttpUrl(cancelUrl, 'cancelUrl');

  const session = await getStripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: amountCents,
          product_data: { name: productName.trim() },
        },
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  if (!session.url) {
    throw new Error('Stripe did not return a checkout URL');
  }
  return session.url;
}
