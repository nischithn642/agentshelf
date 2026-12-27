const isObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyText = (value) =>
  typeof value === "string" && value.trim().length > 0;

const isPositiveInteger = (value) => Number.isInteger(value) && value > 0;

function checkItems(items, problems) {
  if (!Array.isArray(items) || items.length === 0) {
    problems.push("items");
    return;
  }
  items.forEach((item, index) => {
    if (!isObject(item)) {
      problems.push(`items.${index}`);
      return;
    }
    if (!isNonEmptyText(item.sku)) problems.push(`items.${index}.sku`);
    if (!isPositiveInteger(item.qty)) problems.push(`items.${index}.qty`);
  });
}

function checkPayment(payment, problems) {
  if (!isObject(payment)) {
    problems.push("payment");
    return;
  }
  switch (payment.type) {
    case "card":
      if (typeof payment.last4 !== "string" || !/^[0-9]{4}$/.test(payment.last4)) {
        problems.push("payment.last4");
      }
      break;
    case "invoice":
      if (!isNonEmptyText(payment.poNumber)) problems.push("payment.poNumber");
      break;
    default:
      problems.push("payment.type");
  }
}

export function checkOrder(input) {
  const problems = [];
  const order = isObject(input) ? input : {};
  checkItems(order.items, problems);
  checkPayment(order.payment, problems);
  return problems;
}
