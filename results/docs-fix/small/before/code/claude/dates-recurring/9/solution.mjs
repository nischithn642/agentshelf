// rrule is CommonJS without named exports, so it has to come in as a default import.
import pkg from 'rrule';

const { RRule } = pkg;

const ISO_WITH_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Expand an iCalendar RRULE into its first `count` occurrence dates.
 *
 * Per RFC 5545, `start` (DTSTART) is always the first occurrence, even when it
 * does not match the rule, and COUNT includes it. rrule.js does not do this on
 * its own, so it is added here.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR".
 * @param {string} options.start UTC ISO 8601 string with an explicit offset, e.g. "2026-12-27T09:00:00Z".
 * @param {number} options.count Maximum number of dates to return.
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC.
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string');
  }
  if (typeof start !== 'string' || !ISO_WITH_OFFSET.test(start)) {
    throw new TypeError('start must be an ISO 8601 string with a UTC offset (e.g. "2026-12-27T09:00:00Z")');
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }

  const dtstart = new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new RangeError(`start is not a valid date: ${start}`);
  }

  const parsed = RRule.parseString(rule);
  if (parsed.freq === undefined) {
    throw new RangeError(`rule is not a valid RRULE (missing or unknown FREQ): ${rule}`);
  }

  // rrule.js treats dates as UTC wall-clock values, so the UTC fields are the result.
  const recurrence = new RRule({ ...parsed, dtstart });
  const matches = recurrence.all((_, i) => i < count);

  const occurrences =
    matches[0]?.getTime() === dtstart.getTime() ? matches : [dtstart, ...matches];

  // COUNT in the rule caps the total, and DTSTART counts toward it.
  const limit = Math.min(count, parsed.count ?? Infinity);

  return occurrences.slice(0, limit).map((date) => date.toISOString().slice(0, 10));
}
