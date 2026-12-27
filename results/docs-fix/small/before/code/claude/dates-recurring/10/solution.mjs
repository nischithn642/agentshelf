import rrule from 'rrule'

const { rrulestr } = rrule

// Accepts "2026-12-27T10:00:00Z" and "2026-12-27T10:00:00.000Z"; rejects local times and offsets
const UTC_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/

/**
 * Returns the first `count` calendar dates (UTC, "YYYY-MM-DD") produced by an
 * iCalendar RRULE, starting from the UTC instant `start`.
 *
 * Follows rrule.js semantics: `start` is the DTSTART and is only returned if it
 * matches the rule. Sub-daily rules can produce several times on one day; each
 * day is returned once.
 *
 * @param {{ rule: string, start: string, count: number }} options
 * @returns {string[]}
 */
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty RRULE string')
  }
  if (typeof start !== 'string' || !UTC_ISO.test(start) || Number.isNaN(Date.parse(start))) {
    throw new TypeError(`start must be a UTC ISO 8601 string, got ${JSON.stringify(start)}`)
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  if (count === 0) {
    return []
  }

  const recurrence = rrulestr(rule, { dtstart: new Date(start), cache: false })

  const days = []
  const seen = new Set()
  recurrence.all((date) => {
    const day = date.toISOString().slice(0, 10)
    if (!seen.has(day)) {
      seen.add(day)
      days.push(day)
    }
    return days.length < count
  })

  return days
}
