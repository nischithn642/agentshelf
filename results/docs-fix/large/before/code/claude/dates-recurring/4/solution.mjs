// rrule ships a UMD bundle as its Node entry point, so named ESM imports fail.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

function toDateString (date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule ({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO date string')
  }
  if (count === 0) return []

  // Accept either a bare rule value or a full "RRULE:..." line.
  const value = rule.trim().replace(/^RRULE:/i, '')
  const options = RRule.parseString(value)
  if (options.freq === undefined) {
    throw new Error(`Invalid recurrence rule: ${rule}`)
  }
  options.dtstart = dtstart
  options.tzid = null

  // The rule's own COUNT/UNTIL still apply; the iterator stops open-ended rules.
  const dates = new RRule(options).all((_, i) => i < count)
  return dates.map(toDateString)
}
