import rrule from 'rrule'

// rrule ships CommonJS only, so Node can't detect its named exports.
const { RRule, RRuleSet } = rrule

// Expands an iCalendar RRULE into the first `count` occurrence dates (UTC, YYYY-MM-DD).
// `start` is the event's DTSTART as a UTC ISO string. Per RFC 5545, DTSTART is always
// the first instance, even when it doesn't match the rule, so it is added as an RDATE.
export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`)
  }

  const dtstart = new Date(start)
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid UTC ISO string, got ${start}`)
  }

  if (count === 0) return []

  const set = new RRuleSet()
  set.rrule(new RRule({ ...RRule.parseString(rule), dtstart }))
  set.rdate(dtstart)

  const dates = []
  // The iterator stops generation early, so rules without COUNT or UNTIL still work.
  // Results are sorted, so an RDATE that duplicates a rule occurrence is adjacent and skipped.
  set.all((date) => {
    const formatted = formatUtcDate(date)
    if (dates[dates.length - 1] !== formatted) dates.push(formatted)
    return dates.length < count
  })
  return dates
}

// rrule returns dates whose UTC fields hold the wall-clock values, so read them with getUTC*.
function formatUtcDate(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
