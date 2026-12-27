import rrule from 'rrule'

// rrule ships CommonJS for Node; named ESM imports don't resolve.
const { rrulestr } = rrule

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO date string')
  }
  if (count === 0) return []

  // rrulestr accepts a bare value ("FREQ=..."), an "RRULE:" line, or a full
  // multi-line block (EXDATE, RDATE, ...). `start` is used unless the input
  // carries its own DTSTART.
  const parsed = rrulestr(rule.trim(), { dtstart, tzid: 'UTC' })

  // Rules without COUNT/UNTIL are infinite, so stop iterating once we have enough.
  const dates = parsed.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
