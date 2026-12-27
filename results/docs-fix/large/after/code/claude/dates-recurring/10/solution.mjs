// rrule ships CommonJS; named ESM imports fail under Node, so take names from the default export.
import rrule from 'rrule'

const { rrulestr } = rrule

function parseStart(start) {
  if (typeof start !== 'string' || start.trim() === '') {
    throw new TypeError('start must be a UTC ISO date string')
  }
  const date = new Date(start)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function normalizeRule(rule) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  const trimmed = rule.trim()
  // Accept a bare RRULE value ("FREQ=...") or full property lines ("RRULE:FREQ=...", EXDATE, etc.).
  return /^[A-Z-]+[:;]/i.test(trimmed) && !/^FREQ=/i.test(trimmed)
    ? trimmed
    : `RRULE:${trimmed}`
}

export function expandRule({ rule, start, count } = {}) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  if (count === 0) return []

  const dtstart = parseStart(start)
  let recurrence
  try {
    recurrence = rrulestr(normalizeRule(rule), { dtstart, tzid: 'UTC' })
  } catch (err) {
    throw new Error(`Invalid recurrence rule "${rule}": ${err.message}`, { cause: err })
  }

  // Iterator stops generation once enough dates are collected, so open-ended rules terminate.
  const dates = recurrence.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
