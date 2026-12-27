import rrule from 'rrule'

// rrule ships CommonJS for Node; named ESM imports fail, so destructure the default export.
const { rrulestr } = rrule

const MAX_COUNT = 10000

function parseStart (start) {
  if (typeof start !== 'string' || start.trim() === '') {
    throw new TypeError('start must be a UTC ISO date string')
  }
  const value = start.trim()
  // A bare date or a datetime without an offset is treated as UTC, not local time.
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00Z`
    : /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function formatDate (date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule ({ rule, start, count } = {}) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  if (count > MAX_COUNT) {
    throw new RangeError(`count must not exceed ${MAX_COUNT}`)
  }

  const dtstart = parseStart(start)
  if (count === 0) return []

  let recurrence
  try {
    // rrulestr accepts a bare "FREQ=..." value, an "RRULE:" line, or a multi-line
    // block (with EXDATE/RDATE etc.). tzid UTC keeps all arithmetic in UTC.
    recurrence = rrulestr(rule.trim(), { dtstart, tzid: 'UTC' })
  } catch (err) {
    throw new Error(`Invalid recurrence rule "${rule}": ${err.message}`, { cause: err })
  }

  // The iterator stops generation early, so open-ended rules are safe.
  return recurrence.all((_, i) => i < count).map(formatDate)
}
