import pkg from 'rrule'

const { RRule, RRuleSet } = pkg

const UTC_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i

/**
 * Expands an iCalendar recurrence rule into its first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR" (an "RRULE:" prefix is also accepted)
 * @param {string} options.start UTC ISO 8601 string of the event's DTSTART, e.g. "2026-01-15T09:30:00Z"
 * @param {number} options.count Maximum number of dates to return
 * @returns {string[]} "YYYY-MM-DD" dates in UTC, in ascending order. Fewer than `count` are returned
 *   if the rule ends first (COUNT or UNTIL).
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (typeof start !== 'string' || !UTC_ISO_PATTERN.test(start)) {
    throw new TypeError('start must be a UTC ISO 8601 string, e.g. 2026-01-15T09:30:00Z')
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  const dtstart = new Date(start)
  if (Number.isNaN(dtstart.getTime())) {
    throw new RangeError(`start is not a valid date: ${start}`)
  }
  if (count === 0) {
    return []
  }

  const options = RRule.parseString(rule)
  options.dtstart = dtstart
  const recurrence = new RRule(options)

  // RFC 5545 makes DTSTART the first instance even when the rule does not match it.
  // rrule.js omits it in that case, so add it explicitly as an RDATE. Duplicates are removed by the set.
  const set = new RRuleSet()
  set.rrule(recurrence)
  set.rdate(dtstart)

  // rrule.js returns Dates whose UTC fields hold the wall-clock value, and no TZID is set here,
  // so the UTC calendar date is the correct result.
  return set
    .all((_, i) => i < count)
    .map(date => date.toISOString().slice(0, 10))
}
