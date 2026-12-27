// rrule ships a UMD bundle as its Node entry point, so named ESM imports
// are not available; pull the API off the default export instead.
import rrulePkg from 'rrule'

const { rrulestr } = rrulePkg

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

  // Accept a bare value ("FREQ=..."), an "RRULE:" line, or a multi-line block
  // (RRULE/RDATE/EXDATE/...). An explicit DTSTART in the text wins over `start`.
  let parsed
  try {
    parsed = rrulestr(rule.trim(), { dtstart, tzid: 'UTC', forceset: true })
  } catch (err) {
    throw new Error(`Invalid recurrence rule: ${err.message}`, { cause: err })
  }

  return parsed
    .all((_, i) => i < count)
    .map((date) => date.toISOString().slice(0, 10))
}
