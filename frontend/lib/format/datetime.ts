// Owner: Member 1. Date and time formatting (GEN-06). No date library: Intl.DateTimeFormat with an explicit
// time zone. The backend stores every instant in UTC (A-01); flight times are shown in each AIRPORT's IANA
// zone, never in the browser's zone:
//
//   formatInZone(flight.departure.at, flight.departure.airport.timezone)   // "Mon, 10 Jun 2030, 08:00"
//   zoneAbbreviation(flight.departure.at, 'Africa/Cairo')                   // "EEST" (or "GMT+3")
//   formatDateOnly('2030-06-10')                                            // "Mon, 10 Jun 2030": no zone shift
//
// The locale is fixed (en-GB, 24-hour clock), so the server and the browser render the same text.
export const DATE_LOCALE = 'en-GB';

export type DateTimeStyle = 'datetime' | 'date' | 'time';

const STYLES: Record<DateTimeStyle, Intl.DateTimeFormatOptions> = {
  datetime: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  date: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
};

/** A Date from an ISO string or a Date; null when it is not a valid instant. */
export function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True when the runtime knows this IANA zone (e.g. "Africa/Cairo"). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat(DATE_LOCALE, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** An instant shown in the given IANA zone (default UTC). Invalid input gives "—". */
export function formatInZone(
  value: string | number | Date | null | undefined,
  timeZone = 'UTC',
  style: DateTimeStyle = 'datetime',
): string {
  const date = toDate(value);
  if (!date) return '—';
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat(DATE_LOCALE, { ...STYLES[style], timeZone: zone }).format(date);
}

/** The zone's short name at that instant ("UTC", "GMT+4", "EEST"...). DST-aware. */
export function zoneAbbreviation(value: string | number | Date | null | undefined, timeZone = 'UTC'): string {
  const date = toDate(value) ?? new Date(0);
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const part = new Intl.DateTimeFormat(DATE_LOCALE, { timeZone: zone, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? zone;
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isYmd(value: string): boolean {
  const match = YMD.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

/**
 * A calendar date (YYYY-MM-DD: check-in, check-out, search dates, itinerary days) as text. It is a date,
 * not an instant, so no time zone is applied and the day never shifts.
 */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value || !isYmd(value.slice(0, 10))) return '—';
  return new Intl.DateTimeFormat(DATE_LOCALE, { ...STYLES.date, timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

/** Today's date (YYYY-MM-DD) in a zone; by default the browser's (or server's) own zone. */
export function todayIn(timeZone?: string, now: Date = new Date()): string {
  const zone = timeZone && isValidTimeZone(timeZone) ? timeZone : undefined;
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** YYYY-MM-DD plus n days (n may be negative). */
export function addDays(ymd: string, days: number): string {
  const date = new Date(`${ymd}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 245 -> "4h 05m", 50 -> "50m". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest}m`;
  return `${hours}h ${String(rest).padStart(2, '0')}m`;
}
