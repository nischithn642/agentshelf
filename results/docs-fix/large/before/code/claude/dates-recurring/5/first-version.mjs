// rrule ships a UMD build as `main`, so Node's ESM loader only exposes a default export.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

function parseStart(start) {
  const date = start instanceof Date ? new Date(start.getTime()) : new Date(start)
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Invalid start date: ${start}`)
  }
  return date
}

function parseRule(rule) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  // Accept a bare value ("FREQ=..."), an "RRULE:" property line, or a block that
  // also contains DTSTART; only the RRULE part is used since `start` is explicit.
  const lines = rule.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const rruleLine = lines.find((line) => /^RRULE[:;]/i.test(line)) ??
    lines.find((line) => !/^[A-Z-]+[:;]/i.test(line) || /^FREQ=/i.test(line))
  if (!rruleLine) {
    throw new TypeError(`No RRULE found in: ${rule}`)
  }
  const value = rruleLine.replace(/^RRULE[^:]*:/i, '').toUpperCase()
  const options = RRule.parseString(value)
  if (options.freq === undefined || options.freq === null) {
    throw new TypeError(`Rule is missing FREQ: ${rule}`)
  }
  return options
}

function toDateString(date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  if (count === 0) return []

  const options = parseRule(rule)
  const dtstart = parseStart(start)

  // Everything is computed in UTC; a TZID would make rrule shift results by the
  // host machine's offset.
  const rrule = new RRule({ ...options, dtstart, tzid: null }, true)

  // A COUNT/UNTIL in the rule still applies; the iterator caps infinite rules.
  return rrule.all((_date, i) => i < count).map(toDateString)
}
