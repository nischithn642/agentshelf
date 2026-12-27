const CARD_LAST4_PATTERN = /^\d{4}$/;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function checkOrder(input) {
  if (!isObject(input)) {
    return ["order"];
  }

  const problems = [];

  if (!Array.isArray(input.items) || input.items.length === 0) {
    problems.push("items");
  } else {
    for (let i = 0; i < input.items.length; i += 1) {
      const item = input.items[i];
      if (!isObject(item)) {
        problems.push(`items.${i}`);
        continue;
      }

      if (!isNonEmptyString(item.sku)) {
        problems.push(`items.${i}.sku`);
      }

      if (!Number.isInteger(item.qty) || item.qty <= 0) {
        problems.push(`items.${i}.qty`);
      }
    }
  }

  if (!isObject(input.payment)) {
    problems.push("payment");
  } else if (input.payment.type === "card") {
    if (
      typeof input.payment.last4 !== "string" ||
      !CARD_LAST4_PATTERN.test(input.payment.last4)
    ) {
      problems.push("payment.last4");
    }
  } else if (input.payment.type === "invoice") {
    if (!isNonEmptyString(input.payment.poNumber)) {
      problems.push("payment.poNumber");
    }
  } else {
    problems.push("payment.type");
  }

  return problems;
}
