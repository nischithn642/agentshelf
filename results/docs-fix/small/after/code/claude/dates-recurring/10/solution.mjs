import rrule from 'rrule'

// rrule is CommonJS, so named imports fail under Node ESM. Take the names from the default export.
const { RRule, RRuleSet } = rrule

/**
 * Expand an iCalendar recurrence rule into its first `count` occurrence dates.
 *
 * @param {object} options
 * @param {string} options.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR". An "RRULE:" prefix is allowed.
 * @param {string} options.start UTC ISO 8601 string for DTSTART, e.g. "2026-01-31T09:00:00Z".
 * @param {number} options.count Maximum number of dates to return.
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC, in ascending order.
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }

  const dtstart = typeof start === 'string' ? new Date(start) : null
  if (!dtstart || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid UTC ISO string')
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  if (count === 0) {
    return []
  }

  // Set dtstart on the parsed options ourselves. rrulestr() does not apply its
  // dtstart option to the rule, so the rule would start from "now".
  const options = RRule.parseString(rule.trim())
  options.dtstart = dtstart
  const set = new RRuleSet()
  set.rrule(new RRule(options))

  // RFC 5545 §3.8.5.3: DTSTART always counts as the first occurrence. rrule.js
  // omits it unless it matches the rule, so add it explicitly. Duplicates are
  // merged by the set.
  set.rdate(dtstart)

  // The iterator stops generation after `count` results, so rules with no end
  // (no COUNT or UNTIL) do not run forever.
  const dates = set.all((_date, index) => index < count)

  // rrule.js returns UTC-based values, so the ISO date part is the UTC date.
  return dates.map((date) => date.toISOString().slice(0, 10))
}
