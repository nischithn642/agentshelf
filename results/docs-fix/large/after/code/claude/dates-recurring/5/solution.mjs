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
  // It is written into the text because rrulestr ignores options.dtstart when
  // building a set (rrule 2.8.1).
  const lines = rule
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !/^DTSTART[:;]/i.test(line))
  const stamp = dtstart.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const body = lines.map((line) => (/^(RRULE|EXRULE|RDATE|EXDATE)[:;]/i.test(line) ? line : `RRULE:${line}`))
  const text = [`DTSTART:${stamp}`, ...body].join('\n')

  const set = rrulestr(text, { forceset: true })

  // Rules may be unbounded; stop iterating once we have enough occurrences.
  const dates = set.all((_, i) => i < count)
  return dates.map((d) => d.toISOString().slice(0, 10))
}
