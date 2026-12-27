import rrulePkg from 'rrule'

// rrule ships CommonJS without an "exports" map, so Node can't see named exports.
const { rrulestr } = rrulePkg

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty RRULE string')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError('count must be a non-negative integer')
  }
  const dtstart = new Date(start)
  if (typeof start !== 'string' || Number.isNaN(dtstart.getTime())) {
    throw new TypeError('start must be a valid ISO date string')
  }
  if (count === 0) return []

  // `start` is authoritative, so drop any DTSTART line embedded in the rule.
  const source = rule
    .trim()
    .split(/\r?\n/)
    .filter((line) => !/^DTSTART[:;]/i.test(line.trim()))
    .join('\n')

  // Accepts a bare "FREQ=..." value as well as "RRULE:..." (plus RDATE/EXDATE lines).
  // COUNT/UNTIL inside the rule still apply, so fewer than `count` dates may come back.
  const recurrence = rrulestr(source, { dtstart })

  return recurrence
    .all((_, i) => i < count)
    .map((date) => date.toISOString().slice(0, 10))
}
