import { rrulestr } from 'rrule'

// Expands an iCalendar RRULE into the first `count` occurrence dates (UTC, "YYYY-MM-DD").
//
// `start` is the event's DTSTART. Per RFC 5545 it is always the first instance of the
// recurrence set, even when it does not match the rule, so it is added as an RDATE.
// rrule drops it otherwise, and the RRuleSet also dedupes it when the rule already
// produces it. `all()` takes an iterator so that rules with no UNTIL/COUNT stop early.
export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`)
  }

  const dtstart = new Date(start)
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid ISO date string, got ${start}`)
  }

  if (count === 0) return []

  const set = rrulestr(rule, { dtstart, forceset: true })
  set.rdate(dtstart)

  return set
    .all((_, index) => index < count)
    .map((date) => date.toISOString().slice(0, 10))
}
