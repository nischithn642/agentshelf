// rrule ships a UMD bundle as its Node entry point, so named ESM imports
// are not available; pull the classes off the default export instead.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

function parseStart (start) {
  if (typeof start !== 'string' && !(start instanceof Date)) {
    throw new TypeError('start must be an ISO 8601 string')
  }
  let value = start
  // Treat a bare date or a datetime without an offset as UTC, not local time.
  if (typeof value === 'string') {
    value = value.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      value += 'T00:00:00Z'
    } else if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value)) {
      value += 'Z'
    }
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

function extractRRule (rule) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty RRULE string')
  }
  // Accept a bare rule value, an "RRULE:" property line, or a multi-line
  // block. The explicit `start` argument always wins over any DTSTART.
  const lines = rule.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const rruleLines = lines.filter((line) => !/^DTSTART[:;]/i.test(line))
  if (rruleLines.length !== 1) {
    throw new Error('rule must contain exactly one RRULE')
  }
  const value = rruleLines[0].replace(/^RRULE:/i, '')
  if (!/(^|;)FREQ=/i.test(value)) {
    throw new Error('rule must include FREQ')
  }
  return value.toUpperCase()
}

function toDateString (date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule ({ rule, start, count } = {}) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  const dtstart = parseStart(start)
  const options = RRule.parseString(extractRRule(rule))
  if (options.freq === undefined || options.freq === null) {
    throw new Error(`Unsupported rule: ${rule}`)
  }
  if (count === 0) return []

  options.dtstart = dtstart
  options.tzid = null

  const results = []
  new RRule(options).all((date, i) => {
    if (i >= count) return false
    results.push(toDateString(date))
    return true
  })
  return results
}
