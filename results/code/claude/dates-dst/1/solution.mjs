const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const DAY_MS = 86_400_000;

const formatters = new Map();

function formatterFor(zone) {
  let fmt = formatters.get(zone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      era: 'short',
    });
    formatters.set(zone, fmt);
  }
  return fmt;
}

// Offset (ms) of `zone` from UTC at the given instant.
function offsetAt(zone, instantMs) {
  const parts = {};
  for (const { type, value } of formatterFor(zone).formatToParts(new Date(instantMs))) {
    parts[type] = value;
  }
  let year = Number(parts.year);
  if (parts.era === 'BC' || parts.era === 'B') year = 1 - year;
  const wall = Date.UTC(
    year,
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const flooredInstant = Math.floor(instantMs / 1000) * 1000;
  return wall - flooredInstant;
}

// Convert a wall-clock time (expressed as if it were UTC) in `zone` to a real instant.
// Ambiguous times (clocks fall back) resolve to the earlier instant; nonexistent
// times (clocks spring forward) are pushed forward by the length of the gap.
function wallToInstant(zone, wallMs) {
  const before = offsetAt(zone, wallMs - DAY_MS);
  const after = offsetAt(zone, wallMs + DAY_MS);
  const candidates = [...new Set([before, after])]
    .map((offset) => wallMs - offset)
    .filter((instant) => wallMs - offsetAt(zone, instant) === instant)
    .sort((a, b) => a - b);
  if (candidates.length > 0) return candidates[0];
  return wallMs - before;
}

function parseLocal(start) {
  const m = typeof start === 'string' ? LOCAL_RE.exec(start) : null;
  if (!m) {
    throw new TypeError(`start must be a local date-time like "2026-03-01T09:00", got ${JSON.stringify(start)}`);
  }
  const [, y, mo, d, h, mi, s = '0', ms = '0'] = m;
  const fields = {
    year: Number(y),
    month: Number(mo),
    day: Number(d),
    hour: Number(h),
    minute: Number(mi),
    second: Number(s),
    millisecond: Number(ms.padEnd(3, '0')),
  };
  const check = new Date(Date.UTC(fields.year, fields.month - 1, fields.day));
  if (
    fields.month < 1 || fields.month > 12 ||
    check.getUTCDate() !== fields.day || check.getUTCMonth() !== fields.month - 1 ||
    fields.hour > 23 || fields.minute > 59 || fields.second > 59
  ) {
    throw new RangeError(`start is not a valid date-time: ${start}`);
  }
  return fields;
}

function validateZone(zone) {
  if (typeof zone !== 'string' || zone.length === 0) {
    throw new TypeError('zone must be an IANA time zone name like "America/New_York"');
  }
  try {
    formatterFor(zone);
  } catch {
    throw new RangeError(`Unknown time zone: ${zone}`);
  }
}

export function weeklyMeetings({ start, zone, count } = {}) {
  const local = parseLocal(start);
  validateZone(zone);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`);
  }

  const result = [];
  for (let i = 0; i < count; i++) {
    const wallMs = Date.UTC(
      local.year,
      local.month - 1,
      local.day + 7 * i,
      local.hour,
      local.minute,
      local.second,
      local.millisecond,
    );
    result.push(new Date(wallToInstant(zone, wallMs)).toISOString());
  }
  return result;
}
