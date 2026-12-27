import rrule from 'rrule'

const { RRule } = rrule

// Accepts a bare rule ("FREQ=...") or an "RRULE:FREQ=..." line. DTSTART is
// supplied separately via `start`, so any DTSTART/TZID embedded in the rule
// string is ignored to keep results anchored to the caller's UTC start.
function parseRule (rule) {
  const line = rule
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !/^DTSTART[;:]/i.test(l))

  if (!line) throw new Error('rule must contain an RRULE')

  const body = line.replace(/^RRULE:/i, '')
  if (!/(^|;)FREQ=/i.test(body)) throw new Error('rule must specify FREQ')

  const options = RRule.parseString(body)
  delete options.dtstart
  delete options.tzid
  return options
}

function parseStart (start) {
  const date = start instanceof Date ? new Date(start.getTime()) : new Date(start)
  if (Number.isNaN(date.getTime())) throw new Error(`invalid start: ${start}`)
  return date
}

function toDateString (date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule ({ rule, start, count }) {
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a non-empty string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  if (count === 0) return []

  const options = parseRule(rule)
  const dtstart = parseStart(start)

  const recurrence = new RRule({ ...options, dtstart, tzid: 'UTC' })
  // Stop after `count` occurrences so open-ended rules terminate; a COUNT or
  // UNTIL in the rule itself may still end the series earlier.
  return recurrence.all((_, i) => i < count).map(toDateString)
}
