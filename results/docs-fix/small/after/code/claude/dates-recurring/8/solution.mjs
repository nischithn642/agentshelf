// rrule is CommonJS, so named imports fail under Node ESM. Take names from the default export.
import rrule from 'rrule'

const { RRuleSet, rrulestr, datetime } = rrule

const pad = (n, width = 2) => String(n).padStart(width, '0')

/**
 * Expands an iCalendar recurrence rule into its first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR"
 * @param {string} options.start UTC ISO 8601 string used as DTSTART
 * @param {number} options.count Number of dates to return
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }

  const startDate = new Date(start)
  if (Number.isNaN(startDate.getTime())) {
    throw new RangeError(`start is not a valid date: ${start}`)
  }
  if (count === 0) {
    return []
  }

  // Build DTSTART from UTC components. rrule treats these as UTC wall-clock values.
  const dtstart = datetime(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth() + 1,
    startDate.getUTCDate(),
    startDate.getUTCHours(),
    startDate.getUTCMinutes(),
    startDate.getUTCSeconds()
  )

  // RFC 5545 says DTSTART is always the first instance, even when it does not match the rule.
  // rrule does not do this by default, so add it as an RDATE.
  const set = new RRuleSet()
  set.rrule(rrulestr(rule, { dtstart }))
  set.rdate(dtstart)

  const dates = set.all((_, i) => i < count)

  return dates.map(
    (d) => `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  )
}
