import rrule from 'rrule'

// rrule is CommonJS, so named imports fail under Node ESM. Take the names from the default export.
const { datetime, RRule, RRuleSet } = rrule

const ISO_DATE_LENGTH = 10

/**
 * Expand an iCalendar recurrence rule into its first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR"
 * @param {string} options.start UTC ISO 8601 string of DTSTART, e.g. "2026-01-30T09:00:00Z"
 * @param {number} options.count Maximum number of dates to return
 * @returns {string[]} Occurrence dates as "YYYY-MM-DD" in UTC, in ascending order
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
    throw new TypeError(`start is not a valid date: ${start}`)
  }

  // rrule works in "UTC-as-wall-clock" values. Build DTSTART from the UTC fields
  // so the local machine timezone never shifts the result.
  const dtstart = datetime(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth() + 1,
    startDate.getUTCDate(),
    startDate.getUTCHours(),
    startDate.getUTCMinutes(),
    startDate.getUTCSeconds()
  )

  const options = RRule.parseString(rule)
  options.dtstart = dtstart

  // RFC 5545 says DTSTART is always the first instance, even when it does not match
  // the rule (e.g. a Sunday start for "BYDAY=-1FR"). rrule does not do this by default,
  // so add DTSTART as an rdate to match calendar clients.
  const set = new RRuleSet()
  set.rrule(new RRule(options))
  set.rdate(dtstart)

  const occurrences = set.all((_date, index) => index < count)

  return occurrences.map((date) => date.toISOString().slice(0, ISO_DATE_LENGTH))
}
