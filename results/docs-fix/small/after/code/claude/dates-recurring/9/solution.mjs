import rrule from 'rrule';

// rrule is CommonJS, so named imports fail under ESM. Take the names off the default export.
const { RRule } = rrule;

const formatUtcDate = (date) => date.toISOString().slice(0, 10);

/**
 * Returns the first `count` occurrence dates of an iCalendar recurrence rule.
 *
 * @param {{ rule: string, start: string, count: number }} options
 *   rule: RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR" (an "RRULE:" prefix is also accepted)
 *   start: UTC ISO 8601 string for DTSTART
 *   count: number of dates to return
 * @returns {string[]} "YYYY-MM-DD" dates in UTC
 */
export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`);
  }

  const dtstart = new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid ISO date, got ${start}`);
  }

  if (count === 0) {
    return [];
  }

  let recurrence;
  try {
    recurrence = new RRule({ ...RRule.parseString(rule), dtstart });
  } catch (error) {
    throw new TypeError(`Invalid RRULE "${rule}": ${error.message}`);
  }

  const matches = recurrence.all((_, i) => i < count);

  // RFC 5545 makes DTSTART the first instance even when the rule does not match it.
  // rrule.js omits it in that case, so prepend it. COUNT includes DTSTART too, so cap to COUNT.
  const startMatches = matches[0]?.getTime() === dtstart.getTime();
  const dates = startMatches ? matches : [dtstart, ...matches];
  const limit = Math.min(count, recurrence.origOptions.count ?? count);

  return dates.slice(0, limit).map(formatUtcDate);
}
