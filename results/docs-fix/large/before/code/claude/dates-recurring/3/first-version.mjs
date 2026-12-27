// rrule ships a CommonJS bundle, so Node only exposes it as a default export.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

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

  const options = RRule.parseString(normalizeRule(rule))
  if (options.freq === undefined) {
    throw new Error(`rule is missing FREQ: ${rule}`)
  }
  // `start` is authoritative; evaluate in UTC regardless of any TZID/DTSTART in the rule.
  options.dtstart = dtstart
  options.tzid = undefined

  // The iterator stops generation after `count` matches, so infinite rules are safe.
  return new RRule(options).all((_date, i) => i < count).map(toUtcDate)
}

// Accept a bare rule ("FREQ=..."), an "RRULE:" line, or a block with DTSTART/RRULE lines.
function normalizeRule(rule) {
  const lines = rule.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const rrules = lines.filter((line) => !/^DTSTART[:;]/i.test(line))
  if (rrules.length !== 1) {
    throw new Error('rule must contain exactly one RRULE')
  }
  return rrules[0].replace(/^RRULE:/i, '')
}

function toUtcDate(date) {
  return date.toISOString().slice(0, 10)
}
