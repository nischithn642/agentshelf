import rrule from 'rrule';
export function expandRule({ rule, start, count }) {
  const options = rrule.RRule.parseString(rule);
  const r = new rrule.RRule({ ...options, dtstart: new Date(start) });
  return r.all((_, i) => i < count).slice(0, count).map((d) => d.toISOString().slice(0, 10));
}
