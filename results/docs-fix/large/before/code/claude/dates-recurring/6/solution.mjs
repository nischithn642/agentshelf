import rrule from 'rrule'

const { RRule } = rrule

// Expands an RFC 5545 RRULE value from a UTC start instant and returns the
// first `count` occurrences as UTC "YYYY-MM-DD" strings. If the rule itself
// carries COUNT or UNTIL, fewer than `count` dates may be returned.
//
// Like python-dateutil (and most calendar engines), `start` is only returned
// when it matches the rule itself.
export function expandRule ({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }

  const dtstart = parseStart(start)
  const options = parseRule(rule)
  if (count === 0) return []

  const rr = new RRule({ ...options, dtstart, tzid: null })

  return rr
    .all((_date, i) => i < count)
    .map((date) => date.toISOString().slice(0, 10))
}

function parseStart (start) {
  if (typeof start !== 'string' || start.trim() === '') {
    throw new TypeError('start must be an ISO 8601 date string')
  }
  const date = new Date(start.trim())
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function parseRule (rule) {
  if (typeof rule !== 'string') {
    throw new TypeError('rule must be a string')
  }
  const value = rule.trim().replace(/^RRULE:/i, '')
  if (value === '' || /[\r\n]/.test(value)) {
    throw new RangeError(`Invalid RRULE: ${rule}`)
  }

  let options
  try {
    options = RRule.parseString(value)
  } catch (err) {
    throw new RangeError(`Invalid RRULE: ${rule} (${err.message})`)
  }
  if (options.freq === undefined || options.freq === null) {
    throw new RangeError(`Invalid RRULE: ${rule} (FREQ is required)`)
  }
  if (options.interval !== undefined && !(options.interval >= 1)) {
    throw new RangeError(`Invalid RRULE: ${rule} (INTERVAL must be positive)`)
  }
  // DTSTART/TZID are not part of an RRULE value; `start` is authoritative.
  delete options.dtstart
  delete options.tzid
  return options
}
