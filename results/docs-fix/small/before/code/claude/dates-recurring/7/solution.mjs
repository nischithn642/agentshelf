// rrule ships CommonJS, so Node cannot detect its named exports from ESM.
import rrule from 'rrule';

const { rrulestr } = rrule;

// Expands an iCalendar RRULE into the first `count` distinct UTC calendar dates
// on or after `start`. Returns fewer than `count` dates when the rule ends first
// (COUNT or UNTIL).
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string');
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }

  const dtstart = new Date(start);
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO 8601 date string');
  }

  const dates = [];
  if (count === 0) {
    return dates;
  }

  // rrule.js treats the Date's UTC fields as the wall clock, so the ISO string
  // is read back in UTC. Sub-daily rules repeat the same day, so keep only the
  // first occurrence of each day.
  const recurrence = rrulestr(rule.trim(), { dtstart });
  const seen = new Set();

  recurrence.all((occurrence) => {
    const day = occurrence.toISOString().slice(0, 10);
    if (!seen.has(day)) {
      seen.add(day);
      dates.push(day);
    }
    return dates.length < count;
  });

  return dates;
}
