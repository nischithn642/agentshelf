import rrule from 'rrule';

// rrule ships CommonJS, so Node can't detect its named exports; read them from the default export.
const { RRule, RRuleSet } = rrule;

// Requires an explicit offset or "Z" so a bare local time can't slip through.
const UTC_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i;

export function expandRule({ rule, start, count }) {
  if (typeof rule !== 'string' || rule.trim() === '') {
    throw new TypeError('rule must be a non-empty iCalendar RRULE string');
  }
  if (typeof start !== 'string' || !UTC_ISO_PATTERN.test(start) || Number.isNaN(Date.parse(start))) {
    throw new TypeError('start must be an ISO 8601 string with a UTC offset');
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }
  if (count === 0) {
    return [];
  }

  const dtstart = new Date(start);

  // Set dtstart on the options ourselves: rrulestr ignores its dtstart option
  // when it returns a set, which would silently anchor the rule to "now".
  const options = RRule.parseString(rule);
  options.dtstart = dtstart;

  // RFC 5545 counts DTSTART as the first instance, but rrule.js only yields it
  // when it matches the rule, so add it explicitly as an RDATE.
  const occurrences = new RRuleSet();
  occurrences.rrule(new RRule(options));
  occurrences.rdate(dtstart);

  // The iterator stops the walk after `count` items, so rules with no
  // COUNT or UNTIL still terminate.
  const dates = occurrences.all((_date, index) => index < count);

  // rrule.js returns "floating" dates: the UTC fields hold the wall-clock
  // values, so the UTC date is the date we want.
  return dates.map((date) => date.toISOString().slice(0, 10));
}
