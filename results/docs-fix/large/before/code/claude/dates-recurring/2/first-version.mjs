// rrule ships a UMD bundle as its Node entry point, so named ESM imports
// are not available; pull the exports off the default import instead.
import rrule from 'rrule'

const { rrulestr } = rrule

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO 8601 date string')
  }
  if (count === 0) return []

  let parsed
  try {
    parsed = rrulestr(rule.trim(), { dtstart })
  } catch (err) {
    throw new SyntaxError(`Invalid recurrence rule: ${err.message}`)
  }

  // Rules without COUNT/UNTIL are infinite, so stop once we have enough.
  const dates = parsed.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
