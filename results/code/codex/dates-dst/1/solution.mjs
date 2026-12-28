import { Temporal } from '@js-temporal/polyfill';

export function weeklyMeetings({ start, zone, count }) {
  if (typeof start !== 'string') {
    throw new TypeError('start must be a local ISO date-time string');
  }
  const match = /^(?:\d{4}|[+-]\d{6})-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.(\d{1,9}))?)?$/.exec(start);
  if (!match) {
    throw new RangeError('start must be a local ISO date-time without an offset or time zone');
  }
  if (typeof zone !== 'string') {
    throw new TypeError('zone must be a time zone name');
  }
  if (!zone || /^[+\-\u2212]/.test(zone)) {
    throw new RangeError('zone must be a named time zone, not a fixed offset');
  }
  if (!Number.isSafeInteger(count) || count < 0 || count > 0xffffffff) {
    throw new RangeError('count must be a nonnegative integer within the array length limit');
  }

  const first = Temporal.PlainDateTime.from(start, { overflow: 'reject' });
  const options = { disambiguation: 'compatible' };
  const firstMeeting = first.toZonedDateTime(zone, options);
  const fractionalSecondDigits = Math.max(3, match[1]?.length ?? 0);
  const meetings = [];

  for (let week = 0; week < count; week += 1) {
    const meeting = week === 0
      ? firstMeeting
      : first.add({ weeks: week }).toZonedDateTime(zone, options);
    meetings.push(meeting.toInstant().toString({ fractionalSecondDigits }));
  }

  return meetings;
}
