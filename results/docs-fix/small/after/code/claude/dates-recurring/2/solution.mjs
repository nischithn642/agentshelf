import rrule from 'rrule'

// rrule is CommonJS, so named imports fail under Node ESM. Take the names from the default export.
const { RRule, RRuleSet } = rrule

/**
 * Expand an iCalendar RRULE into its first `count` occurrence dates.
 *
 * @param {object} params
 * @param {string} params.rule  RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR" (an optional "RRULE:" prefix is accepted)
 * @param {string} params.start UTC ISO 8601 string of the series start (DTSTART)
 * @param {number} params.count Maximum number of dates to return
 * @returns {string[]} Dates as "YYYY-MM-DD" in UTC
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }

  const dtstart = new Date(start)
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start is not a valid date: ${start}`)
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer: ${count}`)
  }

  const options = RRule.parseString(rule)
  if (options.freq === undefined) {
    throw new TypeError(`Invalid RRULE, FREQ is missing or unknown: "${rule}"`)
  }

  // RFC 5545: DTSTART is always the first instance, even if it doesn't match the rule.
  // rrule.js does not do this on its own, so add it as an rdate. It is deduplicated
  // when it does match.
  const set = new RRuleSet(true)
  set.rrule(new RRule({ ...options, dtstart }, true))
  set.rdate(dtstart)

  // Per RFC 5545, the rule's COUNT includes DTSTART. With the rdate added, the set can
  // hold one more date than COUNT allows, so the result is capped at COUNT as well.
  const limit = options.count == null ? count : Math.min(count, options.count)

  // The iterator form stops early, so rules without COUNT or UNTIL do not run forever.
  return set
    .all((_, i) => i < limit)
    .map((date) => date.toISOString().slice(0, 10))
}
