import rrule from 'rrule'

// rrule ships CommonJS, so named imports are not detected by Node's ESM loader.
const { rrulestr } = rrule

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

  // compatible: true follows RFC 5545, where DTSTART is the first instance.
  const recurrence = rrulestr(rule, { dtstart: startDate, compatible: true })

  return recurrence
    .all((_date, index) => index < count)
    .map(toUtcDateString)
}

function toUtcDateString(date) {
  return date.toISOString().slice(0, 10)
}
