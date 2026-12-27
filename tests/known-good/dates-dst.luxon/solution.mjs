import { DateTime } from 'luxon';
export const weeklyMeetings = ({ start, zone, count }) => Array.from({ length: count }, (_, i) => DateTime.fromISO(start, { zone }).plus({ weeks: i }).toUTC().toISO());
