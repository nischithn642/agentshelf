import { Cron } from 'croner';
export const nextRuns = ({ cron, from, zone, count }) => new Cron(cron, { timezone: zone, paused: true }).nextRuns(count, new Date(from)).map((d) => d.toISOString());
