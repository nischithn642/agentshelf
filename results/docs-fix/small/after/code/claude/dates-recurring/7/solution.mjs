import rrule from 'rrule'

const { RRule, RRuleSet, datetime } = rrule

// Returns the first `count` occurrences of an iCalendar RRULE as "YYYY-MM-DD"
// strings in UTC. `start` is the event's DTSTART as a UTC ISO string.
export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`)
  }

  const startDate = new Date(start)
  if (Number.isNaN(startDate.getTime())) {
    throw new TypeError(`start must be a valid ISO date string, got ${start}`)
  }

  // rrule.js works in "UTC wall clock" dates, so build dtstart from UTC parts
  // rather than passing a Date that would pick up the machine's offset.
  const dtstart = datetime(
    startDate.getUTCFullYear(),
    startDate.getUTCMonth() + 1,
    startDate.getUTCDate(),
    startDate.getUTCHours(),
    startDate.getUTCMinutes(),
    startDate.getUTCSeconds()
  )

  if (count === 0) {
    return []
  }

  const options = { ...RRule.parseString(rule), dtstart }

  // RFC 5545: DTSTART is always the first instance and counts toward COUNT,
  // even when it does not match the rule. rrule.js only yields DTSTART when it
  // matches, so add it explicitly and shorten COUNT by one if it did not match.
  const startMatches =
    new RRule(options).after(dtstart, true)?.getTime() === dtstart.getTime()

  const series = { ...options }
  if (series.count !== undefined && !startMatches) {
    series.count -= 1
  }

  const set = new RRuleSet()
  set.rdate(dtstart)
  if (series.count !== 0) {
    set.rrule(new RRule(series))
  }

  return set
    .all((_date, index) => index < count)
    .map((date) => date.toISOString().slice(0, 10))
}
