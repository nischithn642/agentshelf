import rrule from 'rrule';

// rrule is CommonJS, so named imports fail under ESM. Take the names off the default export.
const { RRule, RRuleSet } = rrule;

const formatUtcDate = (date) => date.toISOString().slice(0, 10);

/**
 * Returns the first `count` occurrence dates of an iCalendar recurrence rule.
 *
 * @param {{ rule: string, start: string, count: number }} options
 *   rule: RRULE value, e.g. "FREQ=MONTHLY;BYDAY=-1FR" (an "RRULE:" prefix is also accepted)
 *   start: UTC ISO 8601 string for DTSTART
 *   count: number of dates to return
 * @returns {string[]} "YYYY-MM-DD" dates in UTC
 */
export function expandRule({ rule, start, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`);
  }

  const dtstart = new Date(start);
  if (Number.isNaN(dtstart.getTime())) {
    throw new TypeError(`start must be a valid ISO date, got ${start}`);
  }

  if (count === 0) {
    return [];
  }

  const options = RRule.parseString(rule);

  // RFC 5545 makes DTSTART the first instance even when the rule does not match it.
  // rrule.js leaves it out in that case, so add it back as an rdate below.
  // COUNT also includes DTSTART, so when it is not a match, the rule itself gets one less.
  const [firstMatch] = new RRule({ ...options, dtstart }).all((_, i) => i < 1);
  const startMatchesRule = firstMatch?.getTime() === dtstart.getTime();

  const ruleOptions = { ...options, dtstart };
  if (options.count !== undefined && !startMatchesRule) {
    ruleOptions.count = options.count - 1;
  }

  const set = new RRuleSet();
  if (ruleOptions.count !== 0) {
    set.rrule(new RRule(ruleOptions));
  }
  set.rdate(dtstart);

  return set.all((_, i) => i < count).map(formatUtcDate);
}
