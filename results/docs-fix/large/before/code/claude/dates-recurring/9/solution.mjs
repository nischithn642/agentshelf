// rrule ships CommonJS without ESM named exports, so use the default import.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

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

  // parseString accepts a bare value ("FREQ=...") or an "RRULE:" line.
  // `start` is authoritative and always UTC, so drop any DTSTART/TZID in the rule.
  const options = RRule.parseString(rule.trim())
  if (options.freq === undefined) {
    throw new Error(`Invalid rule, FREQ is required: ${rule}`)
  }
  options.dtstart = dtstart
  options.tzid = null

  // The rule's own COUNT/UNTIL still apply; the iterator stops us at `count`
  // so infinite rules terminate.
  return new RRule(options)
    .all((_date, i) => i < count)
    .map((date) => date.toISOString().slice(0, 10))
}
