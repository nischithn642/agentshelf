import rrule from 'rrule'

// rrule ships CommonJS, so its named exports are not visible to ESM imports.
const { rrulestr } = rrule

/**
 * Return the first `count` occurrences of an iCalendar recurrence rule,
 * starting from `start`, as UTC calendar dates ("YYYY-MM-DD").
 *
 * @param {{ rule: string, start: string, count: number }} options
 *   rule  - RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR" (an "RRULE:" prefix is accepted)
 *   start - UTC ISO 8601 timestamp, e.g. "2026-01-01T09:30:00Z"
 *   count - maximum number of dates to return
 * @returns {string[]}
 */
export function expandRule({ rule, start, count } = {}) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }

  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid ISO date string, got ${start}`)
  }

  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`)
  }

  // rrule.js treats dtstart and all results as UTC when no TZID is given.
  const recurrence = rrulestr(rule.trim(), { dtstart, tzid: 'UTC' })

  // Stop early with an iterator so rules without COUNT/UNTIL still terminate.
  const occurrences = recurrence.all((_date, index) => index < count)

  return occurrences.map((date) => date.toISOString().slice(0, 10))
}
