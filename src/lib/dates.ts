const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Calendar date in America/New_York, as YYYY-MM-DD. */
export function easternToday(now = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
}

/** Shift a YYYY-MM-DD calendar date by whole days, without a timezone hop. */
export function addCalendarDays(iso: string, days: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole calendar days from `earlier` to `later`. Negative when `later` is first. */
export function calendarDaysBetween(earlier: string, later: string): number | null {
  const from = earlier.slice(0, 10);
  const to = later.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

/** Shift a YYYY-MM-DD calendar date by whole months, clamping the day. */
export function addCalendarMonths(iso: string, delta: number): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  const daysInMonth = new Date(Date.UTC(nextYear, nextMonth + 1, 0)).getUTCDate();
  const nextDay = Math.min(day || 1, daysInMonth);
  return `${nextYear}-${String(nextMonth + 1).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
}

/** Monday on or before this calendar date. */
export function weekStart(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay();
  const delta = weekday === 0 ? -6 : 1 - weekday;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function formatAxisDate(iso: string, withYear: boolean): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1] || '';
  if (withYear) return `${month} '${match[1].slice(2)}`;
  return `${month} ${Number(match[3])}`;
}

export function formatLongDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const month = MONTHS[Number(match[2]) - 1] || '';
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/** "Nov 27" from YYYY-MM-DD. 17:00 UTC matches formatEasternDate so the Eastern day does not shift. */
export function formatEasternMonthDay(value: string): string {
  const day = String(value || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return value;
  const stamp = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 17, 0, 0));
  return stamp.toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
  });
}

/** "Mon, Nov 30" from YYYY-MM-DD. 17:00 UTC keeps the Eastern weekday on the same calendar day. */
export function formatEasternWeekday(value: string): string {
  const day = String(value || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return value;
  const stamp = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 17, 0, 0));
  return stamp.toLocaleDateString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function formatEasternDay(date: Date): string | null {
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
}

/** Turn a "±0500" / "±05:00" / "Z" suffix into an ISO offset. */
function normalizeOffset(offset: string): string | null {
  if (!offset) return null;
  if (offset === 'Z' || offset === 'z') return 'Z';
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  if (!match) return null;
  return `${match[1]}${match[2]}:${match[3]}`;
}

/**
 * Calendar day in America/New_York for one Health Auto Export timestamp.
 * UTC ISO strings are converted to Eastern. A local
 * "YYYY-MM-DD HH:mm:ss -0500" string uses that offset, then the instant
 * is formatted in Eastern. A bare YYYY-MM-DD is kept as written.
 */
export function easternDateFromHealthPoint(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return formatEasternDay(new Date(raw));
  if (raw instanceof Date) return formatEasternDay(raw);
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(.*)$/.exec(value);
  if (match) {
    const datePart = match[1];
    const timePart = match[2].length === 5 ? `${match[2]}:00` : match[2];
    const offset = normalizeOffset(match[3].trim());
    if (!offset) return datePart;
    return formatEasternDay(new Date(`${datePart}T${timePart}${offset}`)) ?? datePart;
  }

  return formatEasternDay(new Date(value));
}

/**
 * Absolute instant for a Health Auto Export timestamp.
 * Calendar dates stay on easternDateFromHealthPoint; this is only for timestamptz columns.
 */
export function healthTimestamp(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;

  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(.*)$/.exec(value);
  if (match) {
    const timePart = match[2].length === 5 ? `${match[2]}:00` : match[2];
    const offset = normalizeOffset(match[3].trim());
    const date = new Date(`${match[1]}T${timePart}${offset ?? ''}`);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Clock time in America/New_York, such as "7:05 AM". */
export function formatEasternTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  });
}
