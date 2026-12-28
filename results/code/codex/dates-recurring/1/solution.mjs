import rrule from 'rrule';

const { RRule } = rrule;

export function expandRule({ rule, start, count }) {
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a nonnegative safe integer');
  }
  if (typeof rule !== 'string' || !rule.trim()) {
    throw new TypeError('rule must be a nonempty iCalendar recurrence rule');
  }
  if (typeof start !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|\+00:00)$/i.test(start)) {
    throw new TypeError('start must be a UTC ISO timestamp');
  }

  const dtstart = new Date(start);
  if (!Number.isFinite(dtstart.getTime()) ||
      dtstart.toISOString().slice(0, 19) !== start.slice(0, 19).toUpperCase()) {
    throw new RangeError('start must contain a valid calendar date and time');
  }

  const text = rule.trim().toUpperCase().replace(/^RRULE:/, '');
  if (/[\r\n]/.test(text)) {
    throw new TypeError('rule must contain one recurrence rule');
  }
  const options = RRule.parseString(text);
  if (options.freq === undefined) {
    throw new TypeError('rule must specify FREQ');
  }
  if (options.interval != null &&
      (!Number.isSafeInteger(options.interval) || options.interval <= 0)) {
    throw new RangeError('INTERVAL must be a positive integer');
  }
  if (options.count != null &&
      (!Number.isSafeInteger(options.count) || options.count <= 0)) {
    throw new RangeError('COUNT must be a positive integer');
  }

  const recurrence = new RRule({
    ...options,
    dtstart,
    count: Math.min(count, options.count ?? count),
  }, true);

  if (count === 0) return [];
  return recurrence.all().map(date => date.toISOString().slice(0, 10));
}
