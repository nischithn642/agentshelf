import rrule from 'rrule'

const { rrulestr } = rrule

// Upper bound on generated occurrences, configurable for deployments that need more.
const MAX_COUNT = Number(process.env.RRULE_MAX_COUNT) || 10000

function toDay(date) {
  return date.toISOString().slice(0, 10)
}

function toIcalUtc(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function normalizeRule(rule) {
  const lines = String(rule)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  // Accept a bare RRULE value, "RRULE:..." lines, and full multi-line rule sets.
  // DTSTART comes from `start`, so any embedded one is dropped.
  return lines
    .filter((line) => !/^DTSTART[:;]/i.test(line))
    .map((line) => (/^[A-Z-]+[:;]/i.test(line) && !/^FREQ=/i.test(line) ? line : `RRULE:${line}`))
    .join('\n')
}

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a non-empty string')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO date string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  if (count > MAX_COUNT) {
    throw new RangeError(`count must not exceed ${MAX_COUNT}`)
  }
  if (count === 0) return []

  // rrulestr ignores its `dtstart` option, so DTSTART is passed in the string itself.
  const set = rrulestr(`DTSTART:${toIcalUtc(dtstart)}\n${normalizeRule(rule)}`, { forceset: true })

  // all() with an iterator stops early, so rules without COUNT/UNTIL stay finite.
  return set.all((_, i) => i < count).map(toDay)
}
