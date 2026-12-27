// rrule's ESM build has no named exports under Node, so take the names from the default export.
import rrule from 'rrule';

const { RRule, RRuleSet } = rrule;

const formatUtcDay = (date) => {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Expand an iCalendar RRULE into the first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR".
 * @param {string} options.start UTC ISO string of the event's first instance (DTSTART).
 * @param {number} options.count Maximum number of dates to return.
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC, in ascending order.
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string');
  }

  const dtstart = new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid ISO date string, got "${start}"`);
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }

  if (count === 0) {
    return [];
  }

  // parseString throws on malformed rules. dtstart comes from `start`, not the rule,
  // so the caller's start always wins.
  const series = new RRuleSet();
  series.rrule(new RRule({ ...RRule.parseString(rule), dtstart }));

  // RFC 5545: DTSTART is always the first instance, even when the rule would not
  // produce it. rrule adds it as an rdate. RRuleSet de-duplicates when the rule matches it.
  series.rdate(dtstart);

  // The iterator stops after `count` dates, so infinite rules terminate.
  return series.all((_, index) => index < count).map(formatUtcDay);
}
