import rrule from 'rrule'

// rrule ships as CommonJS; named ESM imports fail under Node, so destructure the default.
const { RRule } = rrule

const MAX_COUNT = 10000

function parseStart (start) {
  if (typeof start !== 'string' || start.trim() === '') {
    throw new TypeError('start must be a UTC ISO date string')
  }
  const date = new Date(start)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function normalizeRule (rule) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  // Accept a bare value ("FREQ=..."), a prefixed line ("RRULE:FREQ=..."), or a
  // multi-line block. Only the RRULE line is used; `start` is the authoritative DTSTART.
  const lines = rule.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const rruleLines = lines.filter(l => /^RRULE[:;]/i.test(l))
  if (rruleLines.length > 1) {
    throw new RangeError('Only a single RRULE is supported')
  }
  const line = rruleLines[0] ?? lines.find(l => /FREQ=/i.test(l))
  if (!line) {
    throw new RangeError(`Rule has no FREQ: ${rule}`)
  }
  return line.replace(/^RRULE[:;]/i, '').replace(/;+$/, '')
}

function toDateString (date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule ({ rule, start, count } = {}) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  if (count > MAX_COUNT) {
    throw new RangeError(`count must not exceed ${MAX_COUNT}`)
  }

  const dtstart = parseStart(start)
  const options = RRule.parseString(normalizeRule(rule))
  if (options.freq === undefined) {
    throw new RangeError(`Rule has no FREQ: ${rule}`)
  }
  if (count === 0) return []

  // Ignore any DTSTART/TZID embedded in the rule: everything is computed in UTC from `start`.
  delete options.tzid
  const recurrence = new RRule({ ...options, dtstart })

  // Sub-daily rules (HOURLY, MINUTELY, ...) can yield many occurrences per day;
  // the result is a list of distinct dates, so collapse repeats.
  const dates = []
  recurrence.all(date => {
    const day = toDateString(date)
    if (dates[dates.length - 1] !== day) dates.push(day)
    return dates.length < count
  })
  return dates
}
