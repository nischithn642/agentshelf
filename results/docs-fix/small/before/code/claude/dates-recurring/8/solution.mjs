import rrule from 'rrule'

// rrule ships CommonJS, so named imports are not detected by Node's ESM loader.
const { RRuleSet, rrulestr } = rrule

/**
 * Expand an iCalendar recurrence rule into its first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR".
 * @param {string} options.start UTC ISO 8601 start of the event (DTSTART).
 * @param {number} options.count Number of dates to return.
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC.
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty RRULE string')
  }

  const startDate = typeof start === 'string' ? new Date(start) : null
  if (!startDate || Number.isNaN(startDate.getTime())) {
    throw new TypeError('start must be a valid UTC ISO string')
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  if (count === 0) {
    return []
  }

  // RFC 5545 treats DTSTART as the first instance even when the rule does not
  // match it. rrule only does this through an RRuleSet, so add it as an RDATE.
  // rrule's `compatible` option is not used because it throws with `dtstart`.
  const recurrence = new RRuleSet()
  recurrence.rrule(rrulestr(rule, { dtstart: startDate }))
  recurrence.rdate(startDate)

  return recurrence
    .all((_date, index) => index < count)
    .map(toUtcDateString)
}

function toUtcDateString(date) {
  return date.toISOString().slice(0, 10)
}
