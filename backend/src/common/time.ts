// Owner: Member 1. Time-zone helpers (GEN-06, FLT-03, FLT-11, A-02, A-23). Store UTC, convert at the edges.
//   localToUtc('2026-12-01T08:00', 'Africa/Cairo')   -> Date 2026-12-01T06:00:00Z
//   utcToLocal(date, 'Asia/Dubai')                    -> '2026-12-01T10:00'
//   localDateOf(date, 'Africa/Cairo')                 -> '2026-12-01'  (Flight.departureLocalDate)
//   todayIn('Europe/Paris')                           -> today's date in Paris (hotel "today", A-02)
//   dateOnlyToUtc('2026-12-24')                       -> Date 2026-12-24T00:00:00Z (stay nights, itinerary days)
import { DateTime } from 'luxon';

const LOCAL_DATE_TIME = "yyyy-MM-dd'T'HH:mm";
const LOCAL_DATE = 'yyyy-MM-dd';

function assertValid(dt: DateTime, what: string): DateTime {
  if (!dt.isValid) throw new Error(`Invalid ${what}: ${dt.invalidExplanation ?? dt.invalidReason}`);
  return dt;
}

/** A wall-clock time in an IANA zone ("YYYY-MM-DDTHH:mm") to a UTC Date. */
export function localToUtc(localDateTime: string, timeZone: string): Date {
  return assertValid(DateTime.fromISO(localDateTime, { zone: timeZone }), 'local date-time').toUTC().toJSDate();
}

/** A UTC Date to the wall-clock time in an IANA zone, "YYYY-MM-DDTHH:mm". */
export function utcToLocal(date: Date, timeZone: string): string {
  return assertValid(DateTime.fromJSDate(date, { zone: timeZone }), 'date').toFormat(LOCAL_DATE_TIME);
}

/** The calendar date ("YYYY-MM-DD") of an instant in an IANA zone. */
export function localDateOf(date: Date, timeZone: string): string {
  return assertValid(DateTime.fromJSDate(date, { zone: timeZone }), 'date').toFormat(LOCAL_DATE);
}

/** Today's calendar date in an IANA zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localDateOf(now, timeZone);
}

/** "YYYY-MM-DD" to UTC midnight, the stored form of calendar dates. */
export function dateOnlyToUtc(dateOnly: string): Date {
  return assertValid(DateTime.fromISO(dateOnly, { zone: 'utc' }), 'date').startOf('day').toJSDate();
}

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDays(dateOnly: string, days: number): string {
  return assertValid(DateTime.fromISO(dateOnly, { zone: 'utc' }), 'date').plus({ days }).toFormat(LOCAL_DATE);
}

/** True if the string is a valid IANA zone name. */
export function isValidTimeZone(timeZone: string): boolean {
  return DateTime.local().setZone(timeZone).isValid;
}
