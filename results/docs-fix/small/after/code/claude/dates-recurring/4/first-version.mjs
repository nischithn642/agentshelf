import rrule from 'rrule'

// rrule is CommonJS, so named imports fail under Node ESM. Take the names from the default export.
const { RRule, datetime } = rrule

// Returns the first `count` occurrences of an RFC 5545 RRULE as "YYYY-MM-DD" UTC dates.
// Per RFC 5545, DTSTART is always the first occurrence, even if it does not match the rule,
// and COUNT includes it. rrule.js does not do this itself, so it is handled here.
export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty RRULE string')
  }
  if (typeof start !== 'string' || Number.isNaN(Date.parse(start))) {
    throw new TypeError('start must be an ISO 8601 date-time string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  // DTSTART and TZID come from `start` and the UTC convention, so ignore any in the rule string
  const { dtstart: _dtstart, tzid: _tzid, ...options } = RRule.parseString(rule)
  if (options.freq === undefined) {
    throw new RangeError('rule must include FREQ')
  }

  const startDate = new Date(start)
  const dtstart = datetime(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth() + 1,
    startDate.getUTCDate(),
    startDate.getUTCHours(),
    startDate.getUTCMinutes(),
    startDate.getUTCSeconds()
  )
  options.dtstart = dtstart

  if (count === 0) {
    return []
  }

  const firstMatch = new RRule(options).after(dtstart, true)
  const startIsOccurrence = firstMatch !== null && firstMatch.getTime() === dtstart.getTime()

  // When DTSTART is not an occurrence, it fills one slot of COUNT, so the rule supplies one fewer
  if (!startIsOccurrence && options.count !== undefined) {
    options.count -= 1
  }

  const leading = startIsOccurrence ? [] : [dtstart]
  const needed = count - leading.length
  if (needed <= 0 || options.count === 0) {
    return leading.map(formatUtcDate)
  }

  const matches = new RRule(options).all((_, i) => i < needed)
  return [...leading, ...matches].slice(0, count).map(formatUtcDate)
}

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10)
}
