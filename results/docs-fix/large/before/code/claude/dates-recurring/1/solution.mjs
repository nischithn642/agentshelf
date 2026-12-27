// rrule 2.8.x ships a UMD bundle as its Node entry point, so named ESM imports
// are not detectable; the default import exposes the full API.
import rrulePkg from 'rrule'

const { RRule } = rrulePkg

const MAX_COUNT = Number(process.env.RRULE_MAX_COUNT) || 10000

// ISO strings with a time but no offset are parsed as local time by Date;
// the contract says `start` is UTC, so pin those to UTC explicitly.
function parseUtc(start) {
  if (start instanceof Date) return new Date(start.getTime())
  if (typeof start !== 'string' || !start.trim()) {
    throw new TypeError('start must be a UTC ISO date string')
  }
  let s = start.trim()
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/i.test(s)) s += 'Z'
  const date = new Date(s)
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid start date: ${start}`)
  }
  return date
}

// Accepts a bare rule value ("FREQ=..."), an "RRULE:" line, or a multi-line
// iCalendar snippet; only the RRULE content is used.
function extractRule(rule) {
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  const lines = rule.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const line = lines.find((l) => /^RRULE:/i.test(l)) ??
    lines.find((l) => !/^[A-Z-]+[;:]/i.test(l) || /^FREQ=/i.test(l))
  if (!line) throw new SyntaxError(`No RRULE found in: ${rule}`)
  return line.replace(/^RRULE:/i, '')
}

function toYmd(date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }
  if (count > MAX_COUNT) {
    throw new RangeError(`count must not exceed ${MAX_COUNT}`)
  }

  const dtstart = parseUtc(start)
  const value = extractRule(rule)

  let options
  try {
    options = RRule.parseString(value)
  } catch (err) {
    throw new SyntaxError(`Invalid RRULE "${value}": ${err.message}`)
  }
  if (options.freq === undefined || options.freq === null) {
    throw new SyntaxError(`RRULE is missing FREQ: ${value}`)
  }

  // `start` is authoritative and in UTC; ignore any DTSTART/TZID in the rule.
  delete options.tzid
  options.dtstart = dtstart

  let rrule
  try {
    rrule = new RRule(options)
  } catch (err) {
    throw new SyntaxError(`Invalid RRULE "${value}": ${err.message}`)
  }

  if (count === 0) return []

  // Any COUNT/UNTIL in the rule still applies, so fewer dates may be returned.
  const dates = rrule.all((_, i) => i < count)
  return dates.map(toYmd)
}
