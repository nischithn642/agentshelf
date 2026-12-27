// rrule is CommonJS, so named imports fail under Node ESM. Take the names from the default export.
import rrule from 'rrule';

const { RRule, RRuleSet } = rrule;

/**
 * Expand an iCalendar recurrence rule into its first `count` dates (UTC).
 *
 * Per RFC 5545, DTSTART is always the first instance of the set, even when the
 * rule does not match it, and COUNT includes it. rrule.js skips a non-matching
 * dtstart, so it is added explicitly with rdate().
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR"
 * @param {string} options.start UTC ISO 8601 string of the event start
 * @param {number} options.count Number of dates to return
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string');
  }

  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) {
    throw new TypeError('start must be a valid ISO 8601 date-time string');
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer');
  }

  if (count === 0) {
    return [];
  }

  const options = { ...RRule.parseString(rule), dtstart: startDate };

  // Whether start is itself an occurrence of the rule. If not, COUNT must leave
  // room for the explicit start date so the total still equals COUNT.
  const startMatches =
    new RRule(options).after(startDate, true)?.getTime() === startDate.getTime();
  if (!startMatches && options.count !== undefined) {
    options.count -= 1;
  }

  const occurrences = new RRuleSet();
  occurrences.rdate(startDate);
  // A COUNT of 0 would be read as "no limit", so skip the rule entirely.
  if (options.count !== 0) {
    occurrences.rrule(new RRule(options));
  }

  // Stop the iterator at `count` so rules without COUNT or UNTIL terminate.
  return occurrences
    .all((_date, index) => index < count)
    .map((date) => date.toISOString().slice(0, 10));
}
