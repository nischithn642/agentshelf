import rrulePkg from 'rrule';

const { RRule } = rrulePkg;

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a non-empty string');
  }

  const dtstart = start instanceof Date ? start : new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid UTC ISO date string');
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }

  if (count === 0) {
    return [];
  }

  const normalizedRule = rule.trim().replace(/^RRULE:/i, '');
  const options = RRule.parseString(normalizedRule);
  options.dtstart = dtstart;

  const rrule = new RRule(options);
  const dates = rrule.all((_date, index) => index < count);

  return dates.map((date) => date.toISOString().slice(0, 10));
}
