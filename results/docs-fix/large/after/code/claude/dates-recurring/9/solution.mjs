// rrule ships CommonJS; named ESM imports fail under Node, so destructure the default export.
import rrule from 'rrule'

const { rrulestr } = rrule

function parseStart(start) {
  const date = start instanceof Date ? new Date(start.getTime()) : new Date(start)
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Invalid start date: ${start}`)
  }
  return date
}

// Accepts a bare rule ("FREQ=..."), an "RRULE:" line, or a multi-line block that may
// include EXDATE/RDATE/EXRULE. Any DTSTART in the text is dropped: `start` wins.
function normalizeRule(rule) {
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a non-empty string')
  }
  const lines = rule
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^DTSTART[;:]/i.test(line))
  if (lines.length === 0) {
    throw new TypeError('rule contains no recurrence data')
  }
  return lines
    .map((line) => (/^(RRULE|EXRULE|RDATE|EXDATE)[;:]/i.test(line) ? line : `RRULE:${line}`))
    .join('\n')
}

function toICalDateTime(date) {
  return date.toISOString().replace(/\.\d{3}/, '').replace(/[-:]/g, '')
}

function toDateString(date) {
  return date.toISOString().slice(0, 10)
}

export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  if (count === 0) return []

  const dtstart = parseStart(start)
  let set
  try {
    // Pass DTSTART in the text: rrulestr ignores its `dtstart` option when building a set.
    const text = `DTSTART:${toICalDateTime(dtstart)}\n${normalizeRule(rule)}`
    set = rrulestr(text, { forceset: true })
  } catch (err) {
    throw new Error(`Invalid recurrence rule "${rule}": ${err.message}`, { cause: err })
  }

  // The iterator stops generation once we have enough, so unbounded rules are safe.
  const dates = set.all((_, i) => i < count)
  return dates.map(toDateString)
}
