import rrule from 'rrule'

const { RRule } = rrule

// Strict UTC-anchored ISO 8601 timestamp. A bare local time would be parsed
// in the machine's zone, so we require an explicit offset or "Z".
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (typeof start !== 'string' || !ISO_UTC.test(start)) {
    throw new TypeError('start must be an ISO 8601 string with a UTC offset')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  const startDate = new Date(start)
  if (Number.isNaN(startDate.getTime())) {
    throw new RangeError('start is not a valid date')
  }

  // RFC 5545 section 3.8.5.3: DTSTART always counts as the first occurrence,
  // even when it does not match the rule, and COUNT includes it. rrule.js
  // does not do this, so we add it ourselves below.
  const options = RRule.parseString(rule)
  const ruleCount = options.count
  delete options.count

  const limit = ruleCount === undefined ? count : Math.min(count, ruleCount)

  // noCache: each call builds a fresh rule, so caching would only grow memory.
  const generated = new RRule({ ...options, dtstart: startDate }, true).all(
    (_date, i) => i < limit
  )

  const startTime = startDate.getTime()
  const occurrences = generated.some((date) => date.getTime() === startTime)
    ? generated
    : [startDate, ...generated]

  // rrule.js returns "UTC" components, so toISOString gives the correct UTC day.
  return occurrences.slice(0, limit).map((date) => date.toISOString().slice(0, 10))
}
