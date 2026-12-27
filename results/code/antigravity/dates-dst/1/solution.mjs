const LOCAL_ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;

const DAY_MS = 24 * 60 * 60 * 1000;

function parseLocalDateTime(value) {
  if (typeof value !== 'string') {
    throw new TypeError('start must be a local ISO date-time string');
  }

  const match = LOCAL_ISO_RE.exec(value);
  if (!match) {
    throw new RangeError(
      `Invalid local date-time "${value}". Expected format like "2026-03-01T09:00".`
    );
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  const millisecond = match[7] ? Number(match[7].padEnd(3, '0')) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new RangeError(`Invalid local date-time "${value}".`);
  }

  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second, millisecond));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date in "${value}".`);
  }

  return { year, month, day, hour, minute, second, millisecond };
}

function getLocalPartsAsUtcMs(utcMs, formatter) {
  const parts = formatter.formatToParts(new Date(utcMs));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value);
        if (hour === 24) hour = 0;
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
      default:
        break;
    }
  }

  const ms = ((utcMs % 1000) + 1000) % 1000;
  return Date.UTC(year, month - 1, day, hour, minute, second, ms);
}

function zonedLocalToUtcMs(naiveUtcMs, formatter) {
  const offsetBefore = getLocalPartsAsUtcMs(naiveUtcMs - DAY_MS, formatter) - (naiveUtcMs - DAY_MS);
  const offsetAt = getLocalPartsAsUtcMs(naiveUtcMs, formatter) - naiveUtcMs;
  const offsetAfter = getLocalPartsAsUtcMs(naiveUtcMs + DAY_MS, formatter) - (naiveUtcMs + DAY_MS);

  const offsets = new Set([offsetBefore, offsetAt, offsetAfter]);
  const matches = [];

  for (const offset of offsets) {
    const candidate = naiveUtcMs - offset;
    if (getLocalPartsAsUtcMs(candidate, formatter) === naiveUtcMs) {
      matches.push(candidate);
    }
  }

  if (matches.length > 0) {
    // For ambiguous (fall-back) times, pick the earlier occurrence.
    matches.sort((a, b) => a - b);
    return matches[0];
  }

  // For nonexistent (spring-forward) times, shift forward by the gap duration.
  return naiveUtcMs - offsetBefore;
}

export function weeklyMeetings({ start, zone, count }) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be a non-negative integer');
  }

  if (typeof zone !== 'string' || zone.length === 0) {
    throw new TypeError('zone must be a non-empty IANA time zone name');
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const base = parseLocalDateTime(start);
  const results = [];

  for (let i = 0; i < count; i++) {
    const naiveUtcMs = Date.UTC(
      base.year,
      base.month - 1,
      base.day + i * 7,
      base.hour,
      base.minute,
      base.second,
      base.millisecond
    );
    results.push(new Date(zonedLocalToUtcMs(naiveUtcMs, formatter)).toISOString());
  }

  return results;
}
