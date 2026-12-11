// Owner: Member 5. HTL-08: each room night by night for the chosen dates: Available, Booked (with the reservation
// reference) or Blocked (a moderator block, or outside every bookable range). Server-compatible. The table scrolls
// sideways inside its box on small screens; each cell has a text label for screen readers, not only a colour.
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { cx } from '@/components/ui/cx';
import { DateOnly } from '@/components/ui/format';
import type { HotelStatusView, NightStatus } from '../types';
import { countStatuses, nightLabel } from './manage-utils';

const CELL: Record<string, string> = {
  AVAILABLE: 'bg-emerald-100 text-emerald-900',
  BOOKED: 'bg-primary text-white',
  BLOCKED: 'bg-slate-400 text-white',
  NOT_OPEN: 'bg-slate-100 text-slate-400',
};
const SYMBOL: Record<string, string> = { AVAILABLE: '', BOOKED: 'B', BLOCKED: '✕', NOT_OPEN: '–' };

const kind = (night: NightStatus) => (night.status === 'BLOCKED' && night.reason === 'NOT_OPEN' ? 'NOT_OPEN' : night.status);

function dayLabel(ymd: string) {
  const date = new Date(`${ymd}T00:00:00Z`);
  return {
    weekday: date.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
    day: date.getUTCDate(),
    month: date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
  };
}

export function StatusLegend() {
  const items = [
    ['AVAILABLE', 'Available'],
    ['BOOKED', 'Booked (B)'],
    ['BLOCKED', 'Blocked by you (✕)'],
    ['NOT_OPEN', 'Not open for booking (–)'],
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="Legend">
      {items.map(([key, label]) => (
        <li key={key} className="flex items-center gap-2">
          <span aria-hidden="true" className={cx('inline-block size-4 rounded-sm', CELL[key])} />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function RoomStatusGrid({ view, roomHref }: { view: HotelStatusView; roomHref?: (roomId: string) => string }) {
  const days = view.rooms[0]?.nights.map((n) => n.date) ?? [];
  return (
    <div className="relative overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Room status from {view.from} to the night before {view.to}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 min-w-36 border-b border-border bg-surface p-2 text-left font-medium">
              Room
            </th>
            {days.map((day) => {
              const label = dayLabel(day);
              return (
                <th key={day} scope="col" className="border-b border-border px-1 py-2 text-center text-xs font-medium text-muted">
                  <span className="block">{label.weekday}</span>
                  <span className="block text-foreground">{label.day}</span>
                  <span className="block">{label.month}</span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {view.rooms.map((room) => {
            const counts = countStatuses(room.nights);
            return (
              <tr key={room.roomId}>
                <th scope="row" className="sticky left-0 z-10 border-b border-border bg-surface p-2 text-left align-top font-normal">
                  {roomHref ? (
                    <Link href={roomHref(room.roomId)} className="font-medium text-primary hover:underline">
                      {room.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{room.name}</span>
                  )}
                  <span className="block text-xs text-muted">{room.type}</span>
                  {!room.isActive && <Badge tone="warning">Inactive</Badge>}
                  <span className="sr-only">
                    {counts.AVAILABLE} available, {counts.BOOKED} booked, {counts.BLOCKED} blocked
                  </span>
                </th>
                {room.nights.map((night) => {
                  const label = nightLabel(night);
                  return (
                    <td key={night.date} className="border-b border-border p-0.5 text-center">
                      <span
                        title={`${night.date}: ${label}`}
                        className={cx('flex h-8 min-w-7 items-center justify-center rounded-sm text-xs font-semibold', CELL[kind(night)])}
                      >
                        <span aria-hidden="true">{SYMBOL[kind(night)]}</span>
                        <span className="sr-only">
                          {night.date}: {label}
                        </span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The booked nights in the view with their references, so the references are readable without hovering. */
export function BookedList({ view }: { view: HotelStatusView }) {
  const rows: { key: string; room: string; reference: string; from: string; nights: number; held: boolean }[] = [];
  for (const room of view.rooms) {
    for (const night of room.nights) {
      if (night.status !== 'BOOKED') continue;
      const key = `${room.roomId}-${night.bookingId ?? night.reference ?? night.date}`;
      const last = rows.at(-1);
      if (last && last.key === key) last.nights += 1;
      else
        rows.push({
          key,
          room: room.name,
          reference: night.reference ?? 'no reference yet',
          from: night.date,
          nights: 1,
          held: night.bookingStatus === 'PENDING_PAYMENT',
        });
    }
  }
  if (rows.length === 0) return <p className="text-sm text-muted">No booked nights in this period.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {rows.map((row) => (
        <li key={`${row.key}-${row.from}`}>
          Room <span className="font-medium">{row.room}</span>: <span className="font-mono">{row.reference}</span>, {row.nights}{' '}
          {row.nights === 1 ? 'night' : 'nights'} from <DateOnly value={row.from} />
          {row.held && ' (awaiting payment)'}
        </li>
      ))}
    </ul>
  );
}
