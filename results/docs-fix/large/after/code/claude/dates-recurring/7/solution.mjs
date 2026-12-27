import rrule from 'rrule'

const { RRule } = rrule

// Accepts a bare rule ("FREQ=..."), an "RRULE:" property line, or a multi-line
// block; DTSTART lines are ignored because `start` is authoritative.
function extractRuleValue (rule) {
  const lines = rule
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const ruleLines = lines.filter((line) => !/^DTSTART[:;]/i.test(line))
  if (ruleLines.length !== 1) {
    throw new Error('rule must contain exactly one RRULE')
  }
  return ruleLines[0].replace(/^RRULE:/i, '')
}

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

  const options = RRule.parseString(extractRuleValue(rule))
  if (options.freq === undefined) {
    throw new Error('rule must specify FREQ')
  }
  // Treat everything as UTC; a TZID would make rrule shift results into the
  // host's local zone.
  delete options.tzid
  options.dtstart = dtstart

  // The iterator stops generation after `count` items, so infinite rules are safe.
  return new RRule(options)
    .all((_, i) => i < count)
    .map(toDateString)
}
