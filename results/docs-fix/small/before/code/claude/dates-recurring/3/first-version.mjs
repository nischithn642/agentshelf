import pkg from 'rrule';

const { rrulestr } = pkg;

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string');
  }
  if (typeof start !== 'string' || Number.isNaN(Date.parse(start))) {
    throw new TypeError('start must be a valid ISO 8601 string');
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer');
  }
  if (count === 0) {
    return [];
  }

  const dtstart = new Date(start);

  // RFC 5545 says DTSTART is always the first instance. rrule.js leaves it out
  // unless it matches the rule, so add it as an rdate. The set drops duplicates.
  const occurrences = rrulestr(rule, { dtstart, forceset: true });
  occurrences.rdate(dtstart);

  return occurrences.all((_date, i) => i < count).map(toUtcDateString);
}

function toUtcDateString(date) {
  return date.toISOString().slice(0, 10);
}
