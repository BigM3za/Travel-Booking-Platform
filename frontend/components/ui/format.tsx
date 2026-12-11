// Owner: Member 1. GEN-06: money and times, formatted the same way on every page. Server-compatible.
//
//   <Money amount={cabin.totalPrice} />                                       // "EGP 520.00" (PLATFORM_CURRENCY by default)
//   <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />
//     -> "Mon, 10 Jun 2030, 08:00 EEST" in the AIRPORT's zone, whatever the viewer's zone is
//   <LocalTime value={flight.departure.at} timeZone="Asia/Dubai" style="time" />  // "09:00 GST"
//   <DateOnly value={booking.checkIn} />                                      // "Mon, 10 Jun 2030"
//
// Pass the UTC instant (`at`), not the backend's `local` string: the zone abbreviation is computed from it,
// and <time dateTime> keeps the exact instant for machines and screen readers.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { formatDateOnly, formatInZone, zoneAbbreviation, type DateTimeStyle } from '@/lib/format/datetime';
import { formatMoney } from '@/lib/format/money';
import { cx } from './cx';

export function Money({ amount, currency = PLATFORM_CURRENCY, className }: { amount: number | null | undefined; currency?: string; className?: string }) {
  return <span className={cx('tabular-nums', className)}>{formatMoney(amount, currency)}</span>;
}

export function LocalTime({
  value,
  timeZone = 'UTC',
  style = 'datetime',
  showZone = true,
  className,
}: {
  /** The UTC instant (ISO string or Date). */
  value: string | Date | null | undefined;
  /** IANA zone, e.g. the airport's `timezone`. */
  timeZone?: string;
  style?: DateTimeStyle;
  /** Show the zone's abbreviation after the time (default true; ignored for style="date"). */
  showZone?: boolean;
  className?: string;
}) {
  const text = formatInZone(value, timeZone, style);
  if (text === '—') return <span className={className}>—</span>;
  const iso = value instanceof Date ? value.toISOString() : String(value);
  return (
    // The text is the same on the server and in the browser (fixed locale and zone); the warning is
    // suppressed only for rare ICU differences in zone abbreviations between Node and the browser.
    <time dateTime={iso} title={timeZone} className={cx('tabular-nums', className)} suppressHydrationWarning>
      {text}
      {showZone && style !== 'date' && <span className="ml-1 text-subtle">{zoneAbbreviation(value, timeZone)}</span>}
    </time>
  );
}

/** A calendar date (YYYY-MM-DD) such as a check-in date: shown as is, never shifted by a zone. */
export function DateOnly({ value, className }: { value: string | null | undefined; className?: string }) {
  const text = formatDateOnly(value);
  return text === '—' ? <span className={className}>—</span> : <time dateTime={value!.slice(0, 10)} className={className}>{text}</time>;
}
