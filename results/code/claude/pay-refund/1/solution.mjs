import Stripe from 'stripe';

let client;

function getStripe() {
  if (!client) {
    const apiKey = process.env.STRIPE_SECRET_KEY;
    if (!apiKey) {
      throw new Error('STRIPE_SECRET_KEY environment variable is not set');
    }
    client = new Stripe(apiKey, {
      // Retries on network errors / 5xx; the SDK attaches an idempotency key
      // so a retried request can never create a second refund.
      maxNetworkRetries: 2,
      timeout: 20_000,
    });
  }
  return client;
}

/**
 * Issue a (partial) refund against a Stripe payment.
 *
 * @param {object} params
 * @param {string} params.paymentId   Stripe PaymentIntent ID (pi_...) or Charge ID (ch_/py_...).
 * @param {number} params.amountCents Amount to refund, in the smallest currency unit.
 * @param {string} [params.idempotencyKey] Optional key so callers can safely retry the
 *   whole operation (e.g. a support ticket ID) without double-refunding.
 * @returns {Promise<string>} The Stripe refund ID (re_...).
 */
export async function refundPayment({ paymentId, amountCents, idempotencyKey } = {}) {
  if (typeof paymentId !== 'string' || paymentId.trim() === '') {
    throw new TypeError('paymentId must be a non-empty string');
  }
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new RangeError('amountCents must be a positive integer');
  }

  const id = paymentId.trim();
  const params = { amount: amountCents };
  if (id.startsWith('pi_')) {
    params.payment_intent = id;
  } else if (id.startsWith('ch_') || id.startsWith('py_')) {
    params.charge = id;
  } else {
    throw new Error(`Unrecognized Stripe payment ID: ${id}`);
  }

  const options = idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : undefined;

  try {
    const refund = await getStripe().refunds.create(params, options);
    if (refund.status === 'failed' || refund.status === 'canceled') {
      throw new Error(`Refund ${refund.id} ${refund.status}: ${refund.failure_reason ?? 'unknown reason'}`);
    }
    return refund.id;
  } catch (err) {
    if (err instanceof Stripe.errors.StripeError) {
      // e.g. charge_already_refunded, amount exceeds remaining refundable amount
      const wrapped = new Error(`Stripe refund failed for ${id}: ${err.message}`, { cause: err });
      wrapped.code = err.code;
      wrapped.statusCode = err.statusCode;
      throw wrapped;
    }
    throw err;
  }
}
