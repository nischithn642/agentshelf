const isRecord = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isNonEmptyText = (value) =>
  typeof value === 'string' && value.trim().length > 0;

export function checkOrder(input) {
  const problems = [];

  if (!isRecord(input)) return ['items', 'payment'];

  if (!Array.isArray(input.items) || input.items.length === 0) {
    problems.push('items');
  } else {
    for (let index = 0; index < input.items.length; index += 1) {
      const item = input.items[index];
      const path = `items.${index}`;

      if (!isRecord(item)) {
        problems.push(path);
        continue;
      }

      if (!isNonEmptyText(item.sku)) problems.push(`${path}.sku`);
      if (!Number.isInteger(item.qty) || item.qty <= 0) {
        problems.push(`${path}.qty`);
      }
    }
  }

  const payment = input.payment;
  if (!isRecord(payment)) {
    problems.push('payment');
  } else if (payment.type === 'card') {
    if (
      typeof payment.last4 !== 'string' ||
      payment.last4.length !== 4 ||
      !/^[0-9]{4}$/u.test(payment.last4)
    ) {
      problems.push('payment.last4');
    }
  } else if (payment.type === 'invoice') {
    if (!isNonEmptyText(payment.poNumber)) problems.push('payment.poNumber');
  } else {
    problems.push('payment.type');
  }

  return problems;
}
