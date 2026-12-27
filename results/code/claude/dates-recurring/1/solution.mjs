import rrulePkg from 'rrule';

const { rrulestr } = rrulePkg;

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string');
  }
  const dtstart = new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO date string');
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer');
  }
  if (count === 0) return [];

  // Accept bare rules ("FREQ=...") as well as "RRULE:FREQ=..." lines.
  const text = rule.trim();
  const body = /^[A-Z]+:/i.test(text) || text.includes('\n') ? text : `RRULE:${text}`;
  const parsed = rrulestr(body, { dtstart });

  // The iterator callback stops expansion once we have enough results,
  // so unbounded rules never iterate forever.
  return parsed.all((_, i) => i < count).map(toDateString);
}
