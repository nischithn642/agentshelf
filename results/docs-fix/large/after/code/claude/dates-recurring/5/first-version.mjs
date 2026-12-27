// rrule ships as CommonJS, so named imports fail under Node ESM.
import rrule from 'rrule'

const { rrulestr } = rrule

export function expandRule ({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO 8601 date string')
  }
  if (count === 0) return []

  // `start` is authoritative, so drop any DTSTART embedded in the rule text.
  const text = rule
    .split(/\r?\n/)
    .filter((line) => !/^\s*DTSTART[:;]/i.test(line))
    .join('\n')

  const set = rrulestr(text, { dtstart, tzid: 'UTC', forceset: true })

  // Rules may be unbounded; stop iterating once we have enough occurrences.
  const dates = set.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
