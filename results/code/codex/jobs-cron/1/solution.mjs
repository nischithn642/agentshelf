import { CronExpressionParser } from 'cron-parser';

export function nextRuns({ cron, from, zone, count }) {
  if (typeof cron !== 'string' || cron.trim().split(/\s+/).length !== 5) {
    throw new TypeError('cron must contain exactly five fields');
  }
  if (/\bH\b/i.test(cron)) {
    throw new RangeError('Randomized H fields are not supported');
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative safe integer');
  }
  if (typeof zone !== 'string' || zone.length === 0) {
    throw new TypeError('zone must be a time zone name');
  }
  new Intl.DateTimeFormat('en-US', { timeZone: zone });

  const match = typeof from === 'string'
    ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d+))?(?:Z|\+00:00)$/.exec(from)
    : null;
  if (!match) {
    throw new TypeError('from must be a UTC ISO timestamp ending in Z or +00:00');
  }
  const canonical = `${match[1]}T${match[2]}.${(match[3] ?? '').padEnd(3, '0').slice(0, 3)}Z`;
  const currentDate = new Date(canonical);
  if (!Number.isFinite(currentDate.getTime()) || currentDate.toISOString() !== canonical) {
    throw new RangeError('from must be a valid UTC date and time');
  }

  const schedule = CronExpressionParser.parse(cron.trim(), {
    currentDate,
    tz: zone,
  });
  const runs = [];
  for (let i = 0; i < count; i += 1) {
    runs.push(schedule.next().toISOString());
  }
  return runs;
}
