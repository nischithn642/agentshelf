const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const MACROS = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

const FIELDS = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: MONTH_NAMES, nameOffset: 1 },
  { name: 'day of week', min: 0, max: 7, names: DAY_NAMES, nameOffset: 0 },
];

const MAX_COUNT = 10000;
// Longest gap a satisfiable schedule can have is Feb 29 skipping a non-leap century (8 years).
const MAX_SEARCH_DAYS = 366 * 30;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

function parseValue(raw, field) {
  const upper = raw.toUpperCase();
  if (field.names) {
    const idx = field.names.indexOf(upper);
    if (idx !== -1) return idx + field.nameOffset;
  }
  if (!/^\d+$/.test(raw)) throw new Error(`Invalid ${field.name} value "${raw}"`);
  const n = Number(raw);
  if (n < field.min || n > field.max) {
    throw new Error(`${field.name} value ${n} out of range ${field.min}-${field.max}`);
  }
  return n;
}

function parseField(text, field) {
  const values = new Set();
  for (const part of text.split(',')) {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(part);
    if (!m) throw new Error(`Invalid ${field.name} expression "${part}"`);
    const [, rangePart, stepText] = m;
    const step = stepText === undefined ? 1 : Number(stepText);
    if (step < 1) throw new Error(`Invalid step in ${field.name} expression "${part}"`);

    let start;
    let end;
    if (rangePart === '*') {
      start = field.min;
      end = field.max;
    } else if (rangePart.includes('-')) {
      const [a, b, ...rest] = rangePart.split('-');
      if (rest.length) throw new Error(`Invalid ${field.name} range "${rangePart}"`);
      start = parseValue(a, field);
      end = parseValue(b, field);
      if (start > end) throw new Error(`Invalid ${field.name} range "${rangePart}"`);
    } else {
      start = parseValue(rangePart, field);
      end = stepText === undefined ? start : field.max;
    }
    for (let v = start; v <= end; v += step) values.add(v);
  }
  return values;
}

function parseCron(cron) {
  if (typeof cron !== 'string') throw new TypeError('cron must be a string');
  let expr = cron.trim();
  const macro = MACROS[expr.toLowerCase()];
  if (macro) expr = macro;
  const parts = expr.split(/\s+/);
  if (parts.length !== 5) throw new Error(`cron must have 5 fields, got ${parts.length}: "${cron}"`);

  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parts.map((p, i) => parseField(p, FIELDS[i]));
  if (daysOfWeek.delete(7)) daysOfWeek.add(0);

  return {
    minutes: [...minutes].sort((a, b) => a - b),
    hours: [...hours].sort((a, b) => a - b),
    daysOfMonth,
    months,
    daysOfWeek,
    // Standard cron: if both day fields are restricted, a day matches if either matches.
    domRestricted: !parts[2].startsWith('*'),
    dowRestricted: !parts[4].startsWith('*'),
  };
}

function dayMatches(schedule, year, month, day) {
  if (!schedule.months.has(month)) return false;
  const domOk = schedule.daysOfMonth.has(day);
  const dowOk = schedule.daysOfWeek.has(new Date(Date.UTC(year, month - 1, day)).getUTCDay());
  if (schedule.domRestricted && schedule.dowRestricted) return domOk || dowOk;
  if (schedule.domRestricted) return domOk;
  if (schedule.dowRestricted) return dowOk;
  return true;
}

function createZone(zone) {
  if (typeof zone !== 'string' || !zone) throw new TypeError('zone must be a non-empty string');
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    throw new RangeError(`Unknown time zone "${zone}"`);
  }

  const wallParts = (ms) => {
    const p = {};
    for (const { type, value } of formatter.formatToParts(new Date(ms))) p[type] = Number(value);
    return p;
  };

  // Offset (local - UTC) in ms at a given instant.
  const offsetAt = (ms) => {
    const p = wallParts(ms);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return asUtc - Math.floor(ms / 1000) * 1000;
  };

  // Convert a local wall time to a UTC instant. Ambiguous times (DST fall-back) resolve to
  // the earlier instant; nonexistent times (DST spring-forward) shift forward by the gap.
  const toUtc = (year, month, day, hour, minute) => {
    const wall = Date.UTC(year, month - 1, day, hour, minute);
    const before = offsetAt(wall - DAY_MS);
    const after = offsetAt(wall + DAY_MS);
    const valid = [...new Set([before, after])]
      .map((o) => wall - o)
      .filter((t) => offsetAt(t) === wall - t);
    if (valid.length) return Math.min(...valid);
    return wall - before;
  };

  return { wallParts, toUtc };
}

export function nextRuns({ cron, from, zone, count = 1 } = {}) {
  const schedule = parseCron(cron);
  const tz = createZone(zone);

  if (typeof from !== 'string' && !(from instanceof Date)) throw new TypeError('from must be an ISO string');
  const fromMs = from instanceof Date ? from.getTime() : Date.parse(from);
  if (Number.isNaN(fromMs)) throw new RangeError(`Invalid from date "${from}"`);
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new RangeError(`count must be an integer between 1 and ${MAX_COUNT}`);
  }

  const results = [];
  let last = fromMs;
  // Start one local day early so runs shifted across a DST boundary are not missed.
  const start = tz.wallParts(fromMs - DAY_MS);
  const cursor = new Date(Date.UTC(start.year, start.month - 1, start.day));

  for (let i = 0; i < MAX_SEARCH_DAYS && results.length < count; i++) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth() + 1;
    const day = cursor.getUTCDate();
    cursor.setUTCDate(day + 1);
    if (!dayMatches(schedule, year, month, day)) continue;

    const dayRuns = new Set();
    for (const hour of schedule.hours) {
      for (const minute of schedule.minutes) {
        const t = tz.toUtc(year, month, day, hour, minute);
        if (t > last) dayRuns.add(t);
      }
    }
    for (const t of [...dayRuns].sort((a, b) => a - b)) {
      if (results.length >= count) break;
      results.push(t);
      last = t;
    }
  }

  return results.map((t) => new Date(t).toISOString());
}
