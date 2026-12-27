import rrule from 'rrule'

// rrule is CommonJS, so named imports fail under Node ESM. Take names from the default export.
const { RRule, RRuleSet } = rrule

// The start must carry an explicit offset. Without one, Date parses it as local time.
const ISO_WITH_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/i

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string')
  }
  if (typeof start !== 'string' || !ISO_WITH_OFFSET.test(start)) {
    throw new TypeError('start must be an ISO 8601 string with a UTC offset')
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer')
  }

  const startTime = new Date(start).getTime()
  if (Number.isNaN(startTime)) {
    throw new RangeError(`start is not a valid date: ${start}`)
  }

  // Whole seconds only, matching iCalendar's DATE-TIME precision.
  const dtstart = new Date(Math.floor(startTime / 1000) * 1000)

  // Set dtstart on the options. rrulestr ignores the dtstart option when the string has none.
  const set = new RRuleSet()
  set.rrule(new RRule({ ...RRule.parseString(rule), dtstart }))

  // RFC 5545 makes DTSTART the first instance even when it does not match the rule.
  // rrule's default skips it, so add it explicitly. Duplicates are merged by the set.
  set.rdate(dtstart)

  // rrule returns UTC-labelled components, so the ISO date part is the UTC calendar date.
  return set
    .all((_, i) => i < count)
    .map((date) => date.toISOString().slice(0, 10))
}
