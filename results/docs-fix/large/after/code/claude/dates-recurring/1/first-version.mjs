import rrule from 'rrule'

// rrule ships CommonJS only; named ESM imports don't resolve in Node.
const { rrulestr } = rrule

const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i

function parseStart (start) {
  if (start instanceof Date) return new Date(start.getTime())
  if (typeof start !== 'string' || start.trim() === '') {
    throw new TypeError('start must be an ISO date string')
  }
  let s = start.trim()
  // A date-time without an offset would be read as local time; the input is UTC.
  if (s.includes('T') && !HAS_ZONE.test(s)) s += 'Z'
  const date = new Date(s)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function normalizeRule (rule) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  return rule.trim().replace(/;+\s*$/, '')
}

export function expandRule ({ rule, start, count } = {}) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  if (count === 0) return []

  const dtstart = parseStart(start)
  let recurrence
  try {
    recurrence = rrulestr(normalizeRule(rule), { dtstart, tzid: 'UTC' })
  } catch (err) {
    throw new SyntaxError(`Invalid recurrence rule: ${rule} (${err.message})`)
  }

  // The iterator stops early, so unbounded rules (no COUNT/UNTIL) are safe.
  const dates = recurrence.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
